import crypto from 'node:crypto';
import mongoose from 'mongoose';
import TravelGroup from '../models/TravelGroup.js';
import GroupMessage from '../models/GroupMessage.js';
import GroupNotification from '../models/GroupNotification.js';
import User from '../models/User.js';
import Journey from '../models/Journey.js';

const LOCATION_STALE_SECONDS = 120; // > 2 minutes considered stale, never claim live

function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

function isObjectIdValid(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ''));
}

function findMember(group, userId) {
  const target = String(userId);
  return group.members.find((m) => String(m.user?._id || m.user) === target);
}

/**
 * Sanitize a TravelGroup document strictly for an authorized viewer.
 * Never leaks invite hashes or disabled/non-consented location coordinates.
 */
function sanitizeGroupForViewer(groupDoc, viewerId, viewerEmail = '') {
  const obj = typeof groupDoc.toObject === 'function' ? groupDoc.toObject() : { ...groupDoc };
  const viewerIdStr = String(viewerId);
  const myMember = (obj.members || []).find(
    (m) => String(m.user?._id || m.user) === viewerIdStr
  );
  const myRole = myMember?.role || 'member';
  const nowMs = Date.now();

  const sanitizedMembers = (obj.members || []).map((m) => {
    const userObj = m.user && typeof m.user === 'object' ? m.user : {};
    const mId = String(userObj._id || m.user);
    const isSelf = mId === viewerIdStr;

    let locationPayload = null;
    if (
      m.shareLocationWithGroup === true &&
      m.lastLocation?.isActive === true &&
      Number.isFinite(m.lastLocation?.lat) &&
      Number.isFinite(m.lastLocation?.lng)
    ) {
      const updatedMs = m.lastLocation.updatedAt
        ? new Date(m.lastLocation.updatedAt).getTime()
        : 0;
      const ageSeconds = updatedMs ? Math.max(0, Math.floor((nowMs - updatedMs) / 1000)) : null;
      locationPayload = {
        lat: m.lastLocation.lat,
        lng: m.lastLocation.lng,
        accuracy: m.lastLocation.accuracy ?? null,
        updatedAt: m.lastLocation.updatedAt,
        ageSeconds,
        isStale: ageSeconds === null || ageSeconds > LOCATION_STALE_SECONDS,
      };
    }

    return {
      userId: mId,
      name: userObj.name || 'Traveler',
      avatarUrl: userObj.avatarUrl || '',
      homeCity: userObj.homeCity || '',
      role: m.role,
      joinedAt: m.joinedAt,
      isSelf,
      shareLocationWithGroup: Boolean(m.shareLocationWithGroup),
      shareSafetyEventsWithGroup: Boolean(m.shareSafetyEventsWithGroup),
      location: locationPayload,
    };
  });

  // Only owners/admins see full pending invite list (without tokenHash); members see minimal count
  const canManageInvites = myRole === 'owner' || myRole === 'admin';
  const cleanInvitations = (obj.invitations || [])
    .filter((inv) => {
      if (canManageInvites) return inv.status === 'pending';
      return inv.status === 'pending' && viewerEmail && inv.invitedEmail === viewerEmail.toLowerCase();
    })
    .map((inv) => ({
      id: String(inv._id),
      invitedEmail: inv.invitedEmail,
      invitedUserName: inv.invitedUserName || '',
      invitedByName: inv.invitedByName || '',
      status: inv.status,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
    }));

  return {
    id: String(obj._id || obj.id),
    name: obj.name,
    description: obj.description || '',
    ownerId: String(obj.owner?._id || obj.owner),
    linkedJourneyId: obj.linkedJourney ? String(obj.linkedJourney) : null,
    linkedJourneyTitle: obj.linkedJourneyTitle || '',
    myRole,
    myPrivacy: myMember
      ? {
          shareLocationWithGroup: Boolean(myMember.shareLocationWithGroup),
          shareSafetyEventsWithGroup: Boolean(myMember.shareSafetyEventsWithGroup),
          locationActive: Boolean(myMember.lastLocation?.isActive),
        }
      : null,
    members: sanitizedMembers,
    pendingInvitations: cleanInvitations,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

// @desc    Get all groups the authenticated user belongs to + pending invitations addressed to them
// @route   GET /api/groups
// @access  Private
export const getMyGroups = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const userEmail = (req.user.email || '').toLowerCase().trim();
    const now = new Date();

    const groups = await TravelGroup.find({ 'members.user': userId })
      .populate('members.user', 'name avatarUrl homeCity')
      .sort({ updatedAt: -1 });

    // Fetch pending invitations specifically addressed to this authenticated user's verified email
    const invitedGroups = userEmail
      ? await TravelGroup.find({
          'invitations.invitedEmail': userEmail,
          'invitations.status': 'pending',
          'invitations.expiresAt': { $gt: now },
        }).select('name description owner linkedJourneyTitle members invitations')
      : [];

    const pendingInvitations = [];
    for (const g of invitedGroups) {
      // Skip if user is already a member
      if (findMember(g, userId)) continue;
      for (const inv of g.invitations) {
        if (
          inv.invitedEmail === userEmail &&
          inv.status === 'pending' &&
          new Date(inv.expiresAt) > now
        ) {
          pendingInvitations.push({
            groupId: String(g._id),
            groupName: g.name,
            groupDescription: g.description || '',
            linkedJourneyTitle: g.linkedJourneyTitle || '',
            memberCount: g.members?.length || 1,
            invitationId: String(inv._id),
            invitedByName: inv.invitedByName || 'Group Owner',
            expiresAt: inv.expiresAt,
            createdAt: inv.createdAt,
          });
        }
      }
    }

    res.status(200).json({
      success: true,
      groups: groups.map((g) => sanitizeGroupForViewer(g, userId, userEmail)),
      pendingInvitations,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new travel group (caller becomes owner)
// @route   POST /api/groups
// @access  Private
export const createGroup = async (req, res, next) => {
  try {
    const { name, description, linkedJourneyId } = req.body;
    const cleanName = String(name || '').trim();

    if (cleanName.length < 2 || cleanName.length > 80) {
      return res.status(400).json({
        success: false,
        message: 'Group name must be between 2 and 80 characters.',
      });
    }

    let linkedJourney = null;
    let linkedJourneyTitle = '';
    if (linkedJourneyId && isObjectIdValid(linkedJourneyId)) {
      const ownedTrip = await Journey.findOne({
        _id: linkedJourneyId,
        user: req.user._id,
      }).select('_id title');
      if (ownedTrip) {
        linkedJourney = ownedTrip._id;
        linkedJourneyTitle = ownedTrip.title;
      }
    }

    const group = await TravelGroup.create({
      name: cleanName,
      description: String(description || '').trim().slice(0, 300),
      owner: req.user._id,
      linkedJourney,
      linkedJourneyTitle,
      members: [
        {
          user: req.user._id,
          role: 'owner',
          joinedAt: new Date(),
          shareLocationWithGroup: false,
          shareSafetyEventsWithGroup: false,
        },
      ],
    });

    await group.populate('members.user', 'name avatarUrl homeCity');

    res.status(201).json({
      success: true,
      message: `Travel group "${group.name}" created.`,
      group: sanitizeGroupForViewer(group, req.user._id, req.user.email),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single travel group details (authorized members only)
// @route   GET /api/groups/:groupId
// @access  Private
export const getGroupById = async (req, res, next) => {
  try {
    if (!isObjectIdValid(req.params.groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid group identifier.' });
    }

    const group = await TravelGroup.findById(req.params.groupId).populate(
      'members.user',
      'name avatarUrl homeCity'
    );

    if (!group) {
      return res.status(404).json({ success: false, message: 'Travel group not found.' });
    }

    if (!findMember(group, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Only group members may view this travel group.',
      });
    }

    res.status(200).json({
      success: true,
      group: sanitizeGroupForViewer(group, req.user._id, req.user.email),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update group metadata or linked trip (owner/admin only)
// @route   PUT /api/groups/:groupId
// @access  Private
export const updateGroup = async (req, res, next) => {
  try {
    if (!isObjectIdValid(req.params.groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid group identifier.' });
    }

    const group = await TravelGroup.findById(req.params.groupId);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Travel group not found.' });
    }

    const me = findMember(group, req.user._id);
    if (!me || !['owner', 'admin'].includes(me.role)) {
      return res.status(403).json({
        success: false,
        message: 'Only group owners or admins may update group settings.',
      });
    }

    const { name, description, linkedJourneyId } = req.body;
    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        return res.status(400).json({ success: false, message: 'Group name must be 2–80 characters.' });
      }
      group.name = cleanName;
    }
    if (description !== undefined) {
      group.description = String(description).trim().slice(0, 300);
    }
    if (linkedJourneyId !== undefined) {
      if (!linkedJourneyId) {
        group.linkedJourney = null;
        group.linkedJourneyTitle = '';
      } else if (isObjectIdValid(linkedJourneyId)) {
        const ownedTrip = await Journey.findOne({ _id: linkedJourneyId, user: req.user._id }).select('_id title');
        if (ownedTrip) {
          group.linkedJourney = ownedTrip._id;
          group.linkedJourneyTitle = ownedTrip.title;
        }
      }
    }

    await group.save();
    await group.populate('members.user', 'name avatarUrl homeCity');

    res.status(200).json({
      success: true,
      message: 'Group updated.',
      group: sanitizeGroupForViewer(group, req.user._id, req.user.email),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Invite a registered user by email (owner/admin only)
// @route   POST /api/groups/:groupId/invite
// @access  Private
export const inviteMember = async (req, res, next) => {
  try {
    if (!isObjectIdValid(req.params.groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid group identifier.' });
    }

    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email || !/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,})+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
    }

    if (email === (req.user.email || '').toLowerCase()) {
      return res.status(400).json({ success: false, message: 'You are already a member of this group.' });
    }

    const group = await TravelGroup.findById(req.params.groupId).populate('members.user', 'name email');
    if (!group) {
      return res.status(404).json({ success: false, message: 'Travel group not found.' });
    }

    const me = findMember(group, req.user._id);
    if (!me || !['owner', 'admin'].includes(me.role)) {
      return res.status(403).json({
        success: false,
        message: 'Only group owners or admins can send invitations.',
      });
    }

    const targetUser = await User.findOne({ email }).select('_id name email');
    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'No registered TripMate account found for this email address.',
      });
    }

    if (findMember(group, targetUser._id)) {
      return res.status(409).json({
        success: false,
        message: `${targetUser.name} is already a member of this group.`,
      });
    }

    const existingPending = group.invitations.find(
      (i) => i.invitedEmail === email && i.status === 'pending' && new Date(i.expiresAt) > new Date()
    );
    if (existingPending) {
      return res.status(409).json({
        success: false,
        message: 'An active invitation is already pending for this user.',
      });
    }

    const rawToken = crypto.randomBytes(20).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    group.invitations.push({
      tokenHash,
      invitedEmail: email,
      invitedUserName: targetUser.name,
      invitedBy: req.user._id,
      invitedByName: req.user.name,
      status: 'pending',
      expiresAt,
    });

    await group.save();

    // Real in-app notification for the invited registered user
    await GroupNotification.create({
      recipient: targetUser._id,
      group: group._id,
      groupName: group.name,
      type: 'group_invite',
      title: `Travel Group Invitation: ${group.name}`,
      message: `${req.user.name} invited you to coordinate trips in "${group.name}".`,
      deliveryChannel: 'In-App Notification',
      metadata: {
        groupId: String(group._id),
      },
    });

    await group.populate('members.user', 'name avatarUrl homeCity');

    res.status(201).json({
      success: true,
      message: `Invitation sent to ${targetUser.name} (${email}).`,
      inviteToken: rawToken, // Returned once to creator if they wish to share code out-of-band
      group: sanitizeGroupForViewer(group, req.user._id, req.user.email),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Revoke a pending invitation (owner/admin only)
// @route   DELETE /api/groups/:groupId/invitations/:invitationId
// @access  Private
export const revokeInvitation = async (req, res, next) => {
  try {
    if (!isObjectIdValid(req.params.groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid group identifier.' });
    }

    const group = await TravelGroup.findById(req.params.groupId);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Travel group not found.' });
    }

    const me = findMember(group, req.user._id);
    if (!me || !['owner', 'admin'].includes(me.role)) {
      return res.status(403).json({ success: false, message: 'Unauthorized to manage invitations.' });
    }

    const inv = group.invitations.id(req.params.invitationId);
    if (!inv || inv.status !== 'pending') {
      return res.status(404).json({ success: false, message: 'Pending invitation not found.' });
    }

    inv.status = 'revoked';
    await group.save();
    await group.populate('members.user', 'name avatarUrl homeCity');

    res.status(200).json({
      success: true,
      message: 'Invitation revoked.',
      group: sanitizeGroupForViewer(group, req.user._id, req.user.email),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Accept or decline an invitation (by groupId OR invite token; verifies user email match)
// @route   POST /api/groups/invitations/respond
// @access  Private
export const respondToInvitation = async (req, res, next) => {
  try {
    const { groupId, token, action } = req.body;
    if (!['accept', 'decline'].includes(action)) {
      return res.status(400).json({ success: false, message: 'Action must be "accept" or "decline".' });
    }

    const userEmail = (req.user.email || '').toLowerCase().trim();
    const now = new Date();
    let group = null;
    let invitation = null;

    if (token) {
      const hashed = hashToken(String(token).trim());
      group = await TravelGroup.findOne({ 'invitations.tokenHash': hashed }).select('+invitations.tokenHash');
      if (group) {
        invitation = group.invitations.find(
          (i) => i.tokenHash === hashed && i.status === 'pending' && new Date(i.expiresAt) > now
        );
      }
    } else if (groupId && isObjectIdValid(groupId)) {
      group = await TravelGroup.findById(groupId);
      if (group) {
        invitation = group.invitations.find(
          (i) => i.invitedEmail === userEmail && i.status === 'pending' && new Date(i.expiresAt) > now
        );
      }
    }

    if (!group || !invitation) {
      return res.status(404).json({
        success: false,
        message: 'Valid pending invitation not found or expired.',
      });
    }

    // Strict verification: only the intended invited email may accept/decline
    if (invitation.invitedEmail !== userEmail) {
      return res.status(403).json({
        success: false,
        message: 'This invitation belongs to a different account email.',
      });
    }

    if (action === 'decline') {
      invitation.status = 'declined';
      await group.save();
      return res.status(200).json({
        success: true,
        message: `Declined invitation to "${group.name}".`,
      });
    }

    invitation.status = 'accepted';
    if (!findMember(group, req.user._id)) {
      group.members.push({
        user: req.user._id,
        role: 'member',
        joinedAt: new Date(),
        shareLocationWithGroup: false, // Privacy-first default OFF
        shareSafetyEventsWithGroup: false, // Privacy-first default OFF
      });
    }

    await group.save();

    await GroupMessage.create({
      group: group._id,
      sender: req.user._id,
      senderName: req.user.name,
      senderAvatarUrl: req.user.avatarUrl || '',
      type: 'activity',
      text: `${req.user.name} joined "${group.name}". Location sharing is disabled by default.`,
      metadata: { activityType: 'member_joined' },
    });

    await group.populate('members.user', 'name avatarUrl homeCity');

    res.status(200).json({
      success: true,
      message: `Joined "${group.name}".`,
      group: sanitizeGroupForViewer(group, req.user._id, userEmail),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Leave group or remove member (owner/admin can remove others; any member can remove self)
// @route   DELETE /api/groups/:groupId/members/:memberId
// @access  Private
export const removeMemberOrLeave = async (req, res, next) => {
  try {
    if (!isObjectIdValid(req.params.groupId) || !isObjectIdValid(req.params.memberId)) {
      return res.status(400).json({ success: false, message: 'Invalid group or member ID.' });
    }

    const group = await TravelGroup.findById(req.params.groupId);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Travel group not found.' });
    }

    const callerMember = findMember(group, req.user._id);
    if (!callerMember) {
      return res.status(403).json({ success: false, message: 'Unauthorized.' });
    }

    const targetId = String(req.params.memberId);
    const isSelfLeave = targetId === String(req.user._id);

    if (!isSelfLeave && !['owner', 'admin'].includes(callerMember.role)) {
      return res.status(403).json({
        success: false,
        message: 'Only group owners or admins can remove other members.',
      });
    }

    const targetIdx = group.members.findIndex((m) => String(m.user) === targetId);
    if (targetIdx === -1) {
      return res.status(404).json({ success: false, message: 'Member not found in group.' });
    }

    const targetMember = group.members[targetIdx];
    if (!isSelfLeave && targetMember.role === 'owner') {
      return res.status(403).json({ success: false, message: 'Group owner cannot be removed.' });
    }

    group.members.splice(targetIdx, 1);

    // If last member left, clean up group & its messages
    if (group.members.length === 0) {
      await GroupMessage.deleteMany({ group: group._id });
      await GroupNotification.deleteMany({ group: group._id });
      await TravelGroup.findByIdAndDelete(group._id);
      return res.status(200).json({
        success: true,
        deletedGroup: true,
        message: 'You left the group and it was closed with zero remaining members.',
      });
    }

    // Transfer ownership if owner left
    if (targetMember.role === 'owner') {
      const nextOwner = group.members.find((m) => m.role === 'admin') || group.members[0];
      nextOwner.role = 'owner';
      group.owner = nextOwner.user;
    }

    await group.save();
    await group.populate('members.user', 'name avatarUrl homeCity');

    res.status(200).json({
      success: true,
      leftGroup: isSelfLeave,
      message: isSelfLeave ? 'Left travel group cleanly.' : 'Member removed from group.',
      group: isSelfLeave ? null : sanitizeGroupForViewer(group, req.user._id, req.user.email),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update caller's privacy settings in a group (location sharing & safety alerts)
// @route   PUT /api/groups/:groupId/privacy
// @access  Private
export const updateMemberPrivacy = async (req, res, next) => {
  try {
    if (!isObjectIdValid(req.params.groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid group identifier.' });
    }

    const group = await TravelGroup.findById(req.params.groupId);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Travel group not found.' });
    }

    const me = findMember(group, req.user._id);
    if (!me) {
      return res.status(403).json({ success: false, message: 'Only group members can update privacy.' });
    }

    const { shareLocationWithGroup, shareSafetyEventsWithGroup } = req.body;

    if (shareLocationWithGroup !== undefined) {
      me.shareLocationWithGroup = Boolean(shareLocationWithGroup);
      // Immediately clear precise coordinates from DB whenever user stops or pauses sharing
      if (!me.shareLocationWithGroup) {
        me.lastLocation = {
          lat: null,
          lng: null,
          accuracy: null,
          updatedAt: null,
          isActive: false,
        };
      }
    }

    if (shareSafetyEventsWithGroup !== undefined) {
      me.shareSafetyEventsWithGroup = Boolean(shareSafetyEventsWithGroup);
    }

    await group.save();
    await group.populate('members.user', 'name avatarUrl homeCity');

    res.status(200).json({
      success: true,
      message: 'Group privacy preferences updated.',
      group: sanitizeGroupForViewer(group, req.user._id, req.user.email),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update caller's foreground browser location snapshot for an opted-in group
// @route   PUT /api/groups/:groupId/location
// @access  Private
export const updateMemberLocation = async (req, res, next) => {
  try {
    if (!isObjectIdValid(req.params.groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid group identifier.' });
    }

    const group = await TravelGroup.findById(req.params.groupId);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Travel group not found.' });
    }

    const me = findMember(group, req.user._id);
    if (!me) {
      return res.status(403).json({ success: false, message: 'Only group members can update location.' });
    }

    if (!me.shareLocationWithGroup) {
      return res.status(403).json({
        success: false,
        message: 'Enable voluntary location sharing for this group before sharing your position.',
      });
    }

    const { lat, lng, accuracy } = req.body;
    const latNum = parseFloat(lat);
    const lngNum = parseFloat(lng);

    if (
      !Number.isFinite(latNum) ||
      !Number.isFinite(lngNum) ||
      latNum < -90 ||
      latNum > 90 ||
      lngNum < -180 ||
      lngNum > 180
    ) {
      return res.status(400).json({ success: false, message: 'Valid latitude and longitude are required.' });
    }

    me.lastLocation = {
      lat: latNum,
      lng: lngNum,
      accuracy: Number.isFinite(Number(accuracy)) ? Math.round(Number(accuracy)) : null,
      updatedAt: new Date(),
      isActive: true,
    };

    await group.save();
    await group.populate('members.user', 'name avatarUrl homeCity');

    res.status(200).json({
      success: true,
      group: sanitizeGroupForViewer(group, req.user._id, req.user.email),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Stop active location sharing across all groups for authenticated user (logout / safety off)
// @route   POST /api/groups/stop-all-location-sharing
// @access  Private
export const stopAllLocationSharing = async (req, res, next) => {
  try {
    await TravelGroup.updateMany(
      { 'members.user': req.user._id },
      {
        $set: {
          'members.$[m].shareLocationWithGroup': false,
          'members.$[m].lastLocation': {
            lat: null,
            lng: null,
            accuracy: null,
            updatedAt: null,
            isActive: false,
          },
        },
      },
      { arrayFilters: [{ 'm.user': req.user._id }] }
    );

    res.status(200).json({
      success: true,
      message: 'Location sharing stopped across all travel groups.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get persisted group messages & activity feed (authorized members only, supports pagination)
// @route   GET /api/groups/:groupId/messages
// @access  Private
export const getGroupMessages = async (req, res, next) => {
  try {
    if (!isObjectIdValid(req.params.groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid group identifier.' });
    }

    const group = await TravelGroup.findById(req.params.groupId).select('members');
    if (!group) {
      return res.status(404).json({ success: false, message: 'Travel group not found.' });
    }

    if (!findMember(group, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Only group members may read messages.',
      });
    }

    const limit = Math.min(100, Math.max(10, parseInt(req.query.limit, 10) || 40));
    const query = { group: group._id };
    if (req.query.before) {
      const beforeDate = new Date(req.query.before);
      if (!isNaN(beforeDate.getTime())) {
        query.createdAt = { $lt: beforeDate };
      }
    }

    const messagesDesc = await GroupMessage.find(query)
      .sort({ createdAt: -1 })
      .limit(limit + 1);

    const hasMore = messagesDesc.length > limit;
    const sliced = hasMore ? messagesDesc.slice(0, limit) : messagesDesc;
    const chronological = sliced.reverse();

    res.status(200).json({
      success: true,
      hasMore,
      messages: chronological,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Send a persisted chat message or real trip activity update to group
// @route   POST /api/groups/:groupId/messages
// @access  Private
export const postGroupMessage = async (req, res, next) => {
  try {
    if (!isObjectIdValid(req.params.groupId)) {
      return res.status(400).json({ success: false, message: 'Invalid group identifier.' });
    }

    const group = await TravelGroup.findById(req.params.groupId);
    if (!group) {
      return res.status(404).json({ success: false, message: 'Travel group not found.' });
    }

    if (!findMember(group, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Only group members may send messages.',
      });
    }

    const cleanText = String(req.body.text || '').trim();
    if (!cleanText || cleanText.length > 2000) {
      return res.status(400).json({
        success: false,
        message: 'Message text is required (max 2000 characters).',
      });
    }

    const msgType = ['text', 'activity'].includes(req.body.type) ? req.body.type : 'text';

    const message = await GroupMessage.create({
      group: group._id,
      sender: req.user._id,
      senderName: req.user.name,
      senderAvatarUrl: req.user.avatarUrl || '',
      type: msgType,
      text: cleanText,
      metadata: req.body.metadata && typeof req.body.metadata === 'object' ? req.body.metadata : {},
    });

    if (msgType === 'activity') {
      const otherMembers = group.members.filter((m) => String(m.user) !== String(req.user._id));
      if (otherMembers.length > 0) {
        await GroupNotification.insertMany(
          otherMembers.map((m) => ({
            recipient: m.user,
            group: group._id,
            groupName: group.name,
            type: 'trip_update',
            title: `${group.name}: Trip Update`,
            message: `${req.user.name}: ${cleanText}`,
            deliveryChannel: 'In-App Notification',
          }))
        );
      }
    }

    res.status(201).json({
      success: true,
      messageData: message,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Broadcast a real safety/danger-zone event ONLY to groups where caller opted in
// @route   POST /api/groups/safety-broadcast
// @access  Private
export const broadcastSafetyEventToConsentedGroups = async (req, res, next) => {
  try {
    const { severity, zoneName, hazardType, note, coords } = req.body;
    if (!zoneName && !note) {
      return res.status(400).json({ success: false, message: 'Event details are required.' });
    }

    const eventKind =
      severity === 'sos'
        ? 'sos_alert'
        : severity === 'escalation'
        ? 'safety_escalation'
        : severity === 'checkin'
        ? 'safety_checkin'
        : 'safety_warning';

    const groups = await TravelGroup.find({
      members: {
        $elemMatch: {
          user: req.user._id,
          shareSafetyEventsWithGroup: true,
        },
      },
    });

    const notifiedGroups = [];
    for (const group of groups) {
      const prefix =
        eventKind === 'sos_alert'
          ? 'SOS ALERT (Manual Trigger)'
          : eventKind === 'safety_escalation'
          ? 'DANGER ZONE ESCALATION (60s Unconfirmed)'
          : eventKind === 'safety_checkin'
          ? 'SAFETY CHECK-IN'
          : 'DANGER ZONE WARNING';

      const textBody = `${prefix}: ${req.user.name} — ${zoneName || 'Location update'}${hazardType ? ` (${hazardType})` : ''}. ${note || ''}`.trim();

      await GroupMessage.create({
        group: group._id,
        sender: req.user._id,
        senderName: req.user.name,
        senderAvatarUrl: req.user.avatarUrl || '',
        type: 'safety',
        text: textBody,
        metadata: {
          severity: eventKind,
          zoneName: zoneName || '',
          hazardType: hazardType || '',
          coords: Array.isArray(coords) ? coords : undefined,
          deliveryStatus: 'Delivered to In-App Group Feed (No SMS/Push gateway configured)',
        },
      });

      const recipients = group.members.filter((m) => String(m.user) !== String(req.user._id));
      if (recipients.length > 0) {
        await GroupNotification.insertMany(
          recipients.map((m) => ({
            recipient: m.user,
            group: group._id,
            groupName: group.name,
            type: eventKind,
            title: `${prefix} • ${group.name}`,
            message: textBody,
            deliveryChannel: 'In-App Notification (No external SMS/push gateway configured)',
          }))
        );
      }

      notifiedGroups.push({
        groupId: String(group._id),
        groupName: group.name,
        recipientCount: recipients.length,
      });
    }

    res.status(200).json({
      success: true,
      notifiedCount: notifiedGroups.length,
      notifiedGroups,
      deliveryChannel: 'In-App Notification (External SMS/Push unavailable)',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get real in-app notifications for authenticated user
// @route   GET /api/groups/notifications/me
// @access  Private
export const getMyNotifications = async (req, res, next) => {
  try {
    const notifications = await GroupNotification.find({ recipient: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);

    res.status(200).json({
      success: true,
      unreadCount: notifications.filter((n) => !n.read).length,
      notifications,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Mark notifications as read for authenticated user
// @route   PUT /api/groups/notifications/read
// @access  Private
export const markNotificationsRead = async (req, res, next) => {
  try {
    await GroupNotification.updateMany(
      { recipient: req.user._id, read: false },
      { $set: { read: true } }
    );

    res.status(200).json({
      success: true,
      message: 'Notifications marked as read.',
    });
  } catch (error) {
    next(error);
  }
};
