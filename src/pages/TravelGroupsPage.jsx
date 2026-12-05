import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Plus,
  Send,
  Shield,
  ShieldAlert,
  MapPin,
  Check,
  X,
  UserPlus,
  LogOut,
  Route,
  Lock,
  Copy,
  PauseCircle,
  StopCircle,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import InteractiveMap from '../components/map/InteractiveMap';

export default function TravelGroupsPage() {
  const {
    isAuthenticated,
    user,
    journeys,
    travelGroups,
    pendingGroupInvites,
    fetchGroupInbox,
    navigateToJourney,
    openAuthModal,
    addToast,
    reportLiveGpsUpdate,
  } = useApp();

  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [groupSubTab, setGroupSubTab] = useState('chat'); // 'chat' | 'location' | 'members'
  const [groupDetail, setGroupDetail] = useState(null);

  // Chat state
  const [messages, setMessages] = useState([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [isSendingMsg, setIsSendingMsg] = useState(false);

  // Modals & forms
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    description: '',
    linkedJourneyId: '',
  });
  const [isCreating, setIsCreating] = useState(false);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteTokenDisplay, setInviteTokenDisplay] = useState(null);
  const [isInviting, setIsInviting] = useState(false);
  const [redeemToken, setRedeemToken] = useState('');

  // Foreground Location Sharing state
  const [isTrackingPaused, setIsTrackingPaused] = useState(false);
  const [lastPushTimestamp, setLastPushTimestamp] = useState(null);
  const lastLocationPushRef = useRef(0);
  const chatBottomRef = useRef(null);

  const myUserId = String(user?.id || user?._id || '');

  // Ensure valid active selection whenever group list updates
  useEffect(() => {
    if (!travelGroups || travelGroups.length === 0) {
      setSelectedGroupId(null);
      setGroupDetail(null);
      setMessages([]);
      return;
    }
    if (
      !selectedGroupId ||
      !travelGroups.some((g) => String(g.id || g._id) === String(selectedGroupId))
    ) {
      setSelectedGroupId(String(travelGroups[0].id || travelGroups[0]._id));
    }
  }, [travelGroups, selectedGroupId]);

  const loadGroupDetails = useCallback(
    async (gid, silent = false) => {
      if (!gid || !isAuthenticated) return;
      try {
        const res = await api.groups.getById(gid);
        if (res?.group) setGroupDetail(res.group);
      } catch (err) {
        if (!silent) addToast(err.message || 'Unable to load group details', 'error');
      }
    },
    [isAuthenticated, addToast]
  );

  const loadMessages = useCallback(
    async (gid, { before = null, silent = false } = {}) => {
      if (!gid || !isAuthenticated) return;
      if (!silent) setIsLoadingMessages(true);
      try {
        const res = await api.groups.getMessages(gid, {
          ...(before ? { before } : {}),
          limit: 35,
        });
        const incoming = res?.messages || [];
        if (before) {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => String(m._id)));
            const older = incoming.filter((m) => !existingIds.has(String(m._id)));
            return [...older, ...prev];
          });
        } else {
          setMessages((prev) => {
            const pendingLocal = prev.filter(
              (m) => m._localStatus === 'sending' || m._localStatus === 'failed'
            );
            const confirmedIds = new Set(incoming.map((m) => String(m._id)));
            const remainingLocal = pendingLocal.filter((m) => !confirmedIds.has(String(m._id)));
            return [...incoming, ...remainingLocal];
          });
        }
        setHasMoreMessages(Boolean(res?.hasMore));
      } catch (err) {
        if (!silent) addToast(err.message || 'Failed to load messages', 'error');
      } finally {
        if (!silent) setIsLoadingMessages(false);
      }
    },
    [isAuthenticated, addToast]
  );

  useEffect(() => {
    if (!selectedGroupId || !isAuthenticated) return;
    loadGroupDetails(selectedGroupId);
    loadMessages(selectedGroupId);
  }, [selectedGroupId, isAuthenticated, loadGroupDetails, loadMessages]);

  // Adaptive foreground polling for chat & location updates while tab is visible
  useEffect(() => {
    if (!selectedGroupId || !isAuthenticated) return undefined;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadMessages(selectedGroupId, { silent: true });
      loadGroupDetails(selectedGroupId, true);
    }, 4500);
    return () => clearInterval(interval);
  }, [selectedGroupId, isAuthenticated, loadMessages, loadGroupDetails]);

  const activeGroup = useMemo(() => {
    if (groupDetail && String(groupDetail.id || groupDetail._id) === String(selectedGroupId)) {
      return groupDetail;
    }
    return (
      (travelGroups || []).find((g) => String(g.id || g._id) === String(selectedGroupId)) || null
    );
  }, [groupDetail, travelGroups, selectedGroupId]);

  const myMembership = useMemo(() => {
    if (!activeGroup || !myUserId) return null;
    return (activeGroup.members || []).find((m) => String(m.userId) === myUserId) || null;
  }, [activeGroup, myUserId]);

  // Groups where the user explicitly opted into live foreground sharing
  const consentedGroups = useMemo(
    () =>
      (travelGroups || []).filter((g) =>
        (g.members || []).some((m) => String(m.userId) === myUserId && m.shareLocationWithGroup)
      ),
    [travelGroups, myUserId]
  );

  // Strict Foreground-Only Geolocation Watcher when consented & unpaused
  useEffect(() => {
    if (!isAuthenticated || isTrackingPaused || consentedGroups.length === 0) return undefined;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return undefined;

    const pushPosition = (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      reportLiveGpsUpdate({
        isTracking: true,
        gpsStatus: 'acquired',
        liveGps: {
          lat: latitude,
          lng: longitude,
          accuracy: Math.round(accuracy || 0),
          timestamp: pos.timestamp,
        },
        gpsError: null,
      });

      const now = Date.now();
      if (now - lastLocationPushRef.current < 8000) return;
      lastLocationPushRef.current = now;

      consentedGroups.forEach((grp) => {
        const gid = grp.id || grp._id;
        api.groups
          .updateLocation(gid, {
            lat: latitude,
            lng: longitude,
            accuracy: Math.round(accuracy || 0),
          })
          .then(() => {
            setLastPushTimestamp(Date.now());
            if (String(gid) === String(selectedGroupId)) {
              loadGroupDetails(gid, true);
            }
          })
          .catch(() => {});
      });
    };

    const watchId = navigator.geolocation.watchPosition(pushPosition, () => {}, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 12000,
    });

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [
    isAuthenticated,
    isTrackingPaused,
    consentedGroups,
    selectedGroupId,
    loadGroupDetails,
    reportLiveGpsUpdate,
  ]);

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!createForm.name.trim()) return;
    setIsCreating(true);
    try {
      const res = await api.groups.create({
        name: createForm.name.trim(),
        description: createForm.description.trim(),
        linkedJourneyId: createForm.linkedJourneyId || undefined,
      });
      await fetchGroupInbox();
      const newId = res?.group?.id || res?.group?._id;
      if (newId) setSelectedGroupId(String(newId));
      setIsCreateOpen(false);
      setCreateForm({ name: '', description: '', linkedJourneyId: '' });
      addToast('Travel group created.', 'success');
    } catch (err) {
      addToast(err.message || 'Unable to create group', 'error');
    } finally {
      setIsCreating(false);
    }
  };

  const handleRespondInvite = async (groupId, decision, rawToken = null) => {
    try {
      await api.groups.respondInvite({
        groupId: groupId || undefined,
        token: rawToken || undefined,
        action: decision,
      });
      await fetchGroupInbox();
      setRedeemToken('');
      addToast(decision === 'accept' ? 'Joined travel group.' : 'Invitation declined.', 'info');
    } catch (err) {
      addToast(err.message || 'Failed to respond to invitation', 'error');
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !activeGroup) return;
    const gid = activeGroup.id || activeGroup._id;

    const tempId = `local-${Date.now()}`;
    const optimistic = {
      _id: tempId,
      sender: myUserId,
      senderName: user?.name || 'You',
      senderAvatarUrl: user?.avatarUrl || '',
      type: 'text',
      text,
      createdAt: new Date().toISOString(),
      _localStatus: 'sending',
    };

    setMessages((prev) => [...prev, optimistic]);
    setChatInput('');
    setIsSendingMsg(true);

    try {
      const res = await api.groups.postMessage(gid, { text, type: 'text' });
      const saved = res?.messageData;
      setMessages((prev) =>
        prev.map((m) => (m._id === tempId ? { ...saved, _localStatus: 'sent' } : m))
      );
      setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) => (m._id === tempId ? { ...m, _localStatus: 'failed', _error: err.message } : m))
      );
      addToast(err.message || 'Message failed to send', 'error');
    } finally {
      setIsSendingMsg(false);
    }
  };

  const handleRetryMessage = async (failedMsg) => {
    if (!activeGroup) return;
    const gid = activeGroup.id || activeGroup._id;
    setMessages((prev) =>
      prev.map((m) => (m._id === failedMsg._id ? { ...m, _localStatus: 'sending' } : m))
    );
    try {
      const res = await api.groups.postMessage(gid, { text: failedMsg.text, type: 'text' });
      setMessages((prev) =>
        prev.map((m) => (m._id === failedMsg._id ? { ...res.messageData, _localStatus: 'sent' } : m))
      );
    } catch (_) {
      setMessages((prev) =>
        prev.map((m) => (m._id === failedMsg._id ? { ...m, _localStatus: 'failed' } : m))
      );
    }
  };

  const handleShareTripProgress = async () => {
    if (!activeGroup) return;
    const gid = activeGroup.id || activeGroup._id;
    const linked =
      journeys.find((j) => String(j.id || j._id) === String(activeGroup.linkedJourneyId)) ||
      journeys[0];
    const summaryText = linked
      ? `Trip Update — ${linked.title}: ${linked.origin || 'Origin'} to ${linked.destination} (${linked.status || 'Planned'}).`
      : 'Traveler shared an in-app itinerary readiness check-in.';
    try {
      const res = await api.groups.postMessage(gid, { text: summaryText, type: 'activity' });
      if (res?.messageData) setMessages((prev) => [...prev, res.messageData]);
      addToast('Shared trip update with group.', 'success');
    } catch (err) {
      addToast(err.message || 'Could not post trip update', 'error');
    }
  };

  const handleTogglePrivacy = async (field, nextVal) => {
    if (!activeGroup) return;
    const gid = activeGroup.id || activeGroup._id;
    try {
      const res = await api.groups.updatePrivacy(gid, { [field]: nextVal });
      if (res?.group) setGroupDetail(res.group);
      await fetchGroupInbox();
      if (field === 'shareLocationWithGroup' && !nextVal) {
        setIsTrackingPaused(false);
        addToast('Location sharing stopped and coordinates cleared from group.', 'info');
      } else {
        addToast(
          field === 'shareLocationWithGroup'
            ? 'Foreground location sharing enabled for this group.'
            : nextVal
            ? 'Group danger-zone & SOS safety forwarding enabled.'
            : 'Group danger-zone & SOS forwarding disabled.',
          'success'
        );
      }
    } catch (err) {
      addToast(err.message || 'Failed to update privacy settings', 'error');
    }
  };

  const handleInviteMember = async (e) => {
    e.preventDefault();
    if (!activeGroup || !inviteEmail.trim()) return;
    const gid = activeGroup.id || activeGroup._id;
    setIsInviting(true);
    setInviteTokenDisplay(null);
    try {
      const res = await api.groups.invite(gid, inviteEmail.trim());
      setInviteTokenDisplay({ email: inviteEmail.trim(), token: res.inviteToken });
      if (res?.group) setGroupDetail(res.group);
      setInviteEmail('');
      addToast('Group invitation created for registered traveler.', 'success');
    } catch (err) {
      addToast(err.message || 'Unable to send invitation', 'error');
    } finally {
      setIsInviting(false);
    }
  };

  const handleRevokeInvite = async (invId) => {
    if (!activeGroup) return;
    const gid = activeGroup.id || activeGroup._id;
    try {
      await api.groups.revokeInvite(gid, invId);
      await loadGroupDetails(gid);
      addToast('Invitation revoked.', 'info');
    } catch (err) {
      addToast(err.message || 'Could not revoke invitation', 'error');
    }
  };

  const handleRemoveOrLeave = async (targetUserId, isSelf) => {
    if (!activeGroup) return;
    const gid = activeGroup.id || activeGroup._id;
    try {
      await api.groups.removeMemberOrLeave(gid, targetUserId);
      await fetchGroupInbox();
      if (isSelf) {
        setSelectedGroupId(null);
        addToast('Left travel group and cleared your location state.', 'info');
      } else {
        await loadGroupDetails(gid);
        addToast('Member removed from group.', 'info');
      }
    } catch (err) {
      addToast(err.message || 'Unable to update membership', 'error');
    }
  };

  const groupLocationMarkers = useMemo(() => {
    if (!activeGroup) return [];
    return (activeGroup.members || [])
      .filter((m) => m.shareLocationWithGroup && m.location?.lat != null && m.location?.lng != null)
      .map((m) => ({
        userId: m.userId,
        name: m.name,
        lat: m.location.lat,
        lng: m.location.lng,
        updatedAt: m.location.updatedAt,
      }));
  }, [activeGroup]);

  const formatFreshness = (loc) => {
    if (!loc?.updatedAt) return { label: 'No fix yet', stale: true };
    const diffSec =
      typeof loc.ageSeconds === 'number'
        ? loc.ageSeconds
        : Math.max(0, Math.round((Date.now() - new Date(loc.updatedAt).getTime()) / 1000));
    if (diffSec < 60) return { label: `Updated ${diffSec}s ago`, stale: Boolean(loc.isStale) };
    const mins = Math.round(diffSec / 60);
    return { label: `Updated ${mins}m ago`, stale: diffSec > 120 || Boolean(loc.isStale) };
  };

  if (!isAuthenticated) {
    return (
      <div className="bg-travel-card border border-travel rounded-2xl p-8 sm:p-10 text-center space-y-4 max-w-2xl mx-auto mt-6 shadow-travel-card">
        <div className="w-14 h-14 rounded-2xl bg-travel-accent-soft border border-travel flex items-center justify-center mx-auto text-travel-accent">
          <Users className="w-7 h-7" />
        </div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-travel-primary">
          Travel Groups Require an Authenticated Account
        </h1>
        <p className="text-xs sm:text-sm text-travel-secondary leading-relaxed">
          Group chat, registered traveler invitations, trip activity feeds, and voluntary consent-based location sharing sync privately via MongoDB and JWT authorization. Sign in or register to collaborate with companions.
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => openAuthModal('login')}
            className="btn-travel-primary px-5 py-2.5 rounded-xl text-xs font-bold"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-travel-primary">
      {/* Header */}
      <div className="bg-travel-card border border-travel rounded-2xl p-5 sm:p-6 shadow-travel-card flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-travel-accent bg-travel-accent-soft px-2.5 py-0.5 rounded-full border border-travel">
            <Users className="w-3.5 h-3.5" />
            Private Group Travel & Consented Safety
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-travel-primary tracking-tight">
            Travel Groups
          </h1>
          <p className="text-xs sm:text-sm text-travel-secondary max-w-2xl">
            Coordinate trips, message companions, share itinerary progress, and optionally share live foreground location or safety alerts with explicit group consent.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="btn-travel-primary px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shrink-0 self-start lg:self-auto"
        >
          <Plus className="w-4 h-4" />
          Create Travel Group
        </button>
      </div>

      {/* Pending Invitations Inbox + Token Redeem */}
      {(pendingGroupInvites?.length > 0 || travelGroups?.length === 0) && (
        <div className="bg-travel-card border border-travel rounded-2xl p-4 sm:p-5 space-y-3 shadow-travel-card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-travel-primary flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-travel-accent" />
              Pending Group Invitations ({pendingGroupInvites?.length || 0})
            </h2>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={redeemToken}
                onChange={(e) => setRedeemToken(e.target.value)}
                placeholder="Paste invite token..."
                className="bg-travel-subtle border border-travel rounded-xl px-3 py-1.5 text-xs text-travel-primary w-44"
              />
              <button
                type="button"
                disabled={!redeemToken.trim()}
                onClick={() => handleRespondInvite(null, 'accept', redeemToken.trim())}
                className="btn-travel-secondary px-3 py-1.5 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                Redeem
              </button>
            </div>
          </div>

          {pendingGroupInvites?.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pendingGroupInvites.map((inv) => (
                <div
                  key={inv.invitationId || inv.groupId}
                  className="bg-travel-subtle border border-travel rounded-xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-travel-primary truncate">{inv.groupName}</div>
                    <div className="text-[11px] text-travel-secondary">
                      Invited by {inv.invitedByName}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRespondInvite(inv.groupId, 'accept')}
                      className="btn-travel-primary px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRespondInvite(inv.groupId, 'decline')}
                      className="btn-travel-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Group Workspace */}
      {travelGroups.length === 0 ? (
        <div className="bg-travel-card border border-travel rounded-2xl p-10 text-center space-y-3">
          <Users className="w-10 h-10 text-travel-accent/60 mx-auto" />
          <h3 className="text-base font-bold text-travel-primary">No Travel Groups Yet</h3>
          <p className="text-xs sm:text-sm text-travel-secondary max-w-md mx-auto">
            Start a private travel group for your rail corridor, road trip, or family tour to invite fellow registered TripMate travelers.
          </p>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Create First Group
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Group List */}
          <div className="lg:col-span-4 space-y-2.5">
            {travelGroups.map((grp) => {
              const gid = String(grp.id || grp._id);
              const isSelected = gid === String(selectedGroupId);
              const myMem = (grp.members || []).find((m) => String(m.userId) === myUserId);
              return (
                <button
                  key={gid}
                  type="button"
                  onClick={() => setSelectedGroupId(gid)}
                  className={`w-full text-left p-4 rounded-2xl border transition space-y-2 ${
                    isSelected
                      ? 'bg-travel-accent-soft border-travel-accent shadow-travel-card'
                      : 'bg-travel-card border-travel hover:border-travel-strong'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-travel-primary truncate">{grp.name}</h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-travel-card border border-travel text-travel-secondary shrink-0">
                      {grp.members?.length || 1} members
                    </span>
                  </div>
                  {grp.linkedJourneyTitle && (
                    <div className="text-[11px] text-travel-accent font-medium flex items-center gap-1 truncate">
                      <Route className="w-3 h-3 shrink-0" />
                      <span className="truncate">{grp.linkedJourneyTitle}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    <span
                      className={`px-2 py-0.5 rounded-md border border-travel ${
                        myMem?.shareLocationWithGroup
                          ? 'bg-travel-success-soft text-travel-success font-semibold'
                          : 'bg-travel-subtle text-travel-muted'
                      }`}
                    >
                      {myMem?.shareLocationWithGroup ? 'GPS Shared' : 'GPS Private'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border border-travel ${
                        myMem?.shareSafetyEventsWithGroup
                          ? 'bg-travel-warning-soft text-travel-warning font-semibold'
                          : 'bg-travel-subtle text-travel-muted'
                      }`}
                    >
                      {myMem?.shareSafetyEventsWithGroup ? 'Safety Alerts On' : 'Safety Private'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Workspace */}
          {activeGroup && (
            <div className="lg:col-span-8 bg-travel-card border border-travel rounded-2xl p-4 sm:p-5 shadow-travel-card space-y-4">
              {/* Group Workspace Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-travel pb-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-extrabold text-travel-primary truncate">
                      {activeGroup.name}
                    </h2>
                    {myMembership && (
                      <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-travel-subtle border border-travel text-travel-secondary">
                        {myMembership.role}
                      </span>
                    )}
                  </div>
                  {activeGroup.description && (
                    <p className="text-xs text-travel-secondary">{activeGroup.description}</p>
                  )}
                  {activeGroup.linkedJourneyTitle && (
                    <button
                      type="button"
                      onClick={() => navigateToJourney(activeGroup.linkedJourneyId)}
                      className="text-xs text-travel-accent hover:underline inline-flex items-center gap-1 font-semibold"
                    >
                      <Route className="w-3.5 h-3.5" />
                      Linked Trip: {activeGroup.linkedJourneyTitle}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setGroupSubTab('members')}
                    className="btn-travel-secondary px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Invite
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveOrLeave(myUserId, true)}
                    className="px-3 py-1.5 rounded-xl border border-travel text-xs font-semibold text-travel-error hover:bg-travel-subtle flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Leave
                  </button>
                </div>
              </div>

              {/* Sub-tabs */}
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'chat', label: 'Group Chat & Trip Feed', icon: MessageSquare },
                  { id: 'location', label: 'Location & Safety Privacy', icon: Shield },
                  { id: 'members', label: `Members (${activeGroup.members?.length || 1})`, icon: Users },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = groupSubTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setGroupSubTab(t.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition ${
                        active
                          ? 'btn-travel-primary border-transparent'
                          : 'bg-travel-subtle text-travel-secondary border-travel hover:text-travel-primary'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* SUB-TAB 1: GROUP CHAT & TRIP ACTIVITY */}
              {groupSubTab === 'chat' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-travel-subtle p-2.5 rounded-xl border border-travel text-xs">
                    <span className="text-travel-secondary">
                      Real MongoDB-persisted messages & trip updates
                    </span>
                    <button
                      type="button"
                      onClick={handleShareTripProgress}
                      className="btn-travel-secondary px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5"
                    >
                      <Route className="w-3 h-3 text-travel-accent" />
                      Share Trip Progress
                    </button>
                  </div>

                  {/* Message Feed */}
                  <div className="bg-travel-subtle border border-travel rounded-2xl p-3.5 h-[340px] overflow-y-auto space-y-2.5 flex flex-col">
                    {hasMoreMessages && (
                      <button
                        type="button"
                        onClick={() =>
                          loadMessages(activeGroup.id || activeGroup._id, {
                            before: messages[0]?.createdAt,
                          })
                        }
                        className="self-center text-[11px] font-semibold text-travel-accent hover:underline py-1"
                      >
                        Load Older Messages
                      </button>
                    )}

                    {isLoadingMessages && messages.length === 0 ? (
                      <div className="m-auto flex items-center gap-2 text-xs text-travel-muted">
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading conversation...
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="m-auto text-center space-y-1 max-w-xs">
                        <MessageSquare className="w-7 h-7 text-travel-muted mx-auto" />
                        <p className="text-xs font-bold text-travel-primary">No messages yet</p>
                        <p className="text-[11px] text-travel-muted">
                          Send the first itinerary note or station rendezvous message to this group.
                        </p>
                      </div>
                    ) : (
                      messages.map((m) => {
                        const isMine = String(m.sender) === myUserId;
                        const isSafety = m.type === 'safety';
                        const isActivity = m.type === 'activity';

                        return (
                          <div
                            key={m._id}
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 border ${
                              isSafety
                                ? 'self-center w-full bg-red-500/10 border-red-500/30 text-travel-primary'
                                : isActivity
                                ? 'self-center bg-travel-accent-soft border-travel text-travel-primary'
                                : isMine
                                ? 'self-end bg-travel-card border-travel-accent text-travel-primary'
                                : 'self-start bg-travel-card border-travel text-travel-primary'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 text-[10px] text-travel-muted">
                              <span className="font-bold text-travel-accent">
                                {isMine ? 'You' : m.senderName}
                                {isSafety ? ' • Safety Alert' : isActivity ? ' • Activity' : ''}
                              </span>
                              <span className="tabular-nums-clean">
                                {new Date(m.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            <p className="leading-relaxed whitespace-pre-wrap break-words">{m.text}</p>
                            {m._localStatus === 'sending' && (
                              <span className="text-[10px] text-travel-muted block">Sending...</span>
                            )}
                            {m._localStatus === 'failed' && (
                              <button
                                type="button"
                                onClick={() => handleRetryMessage(m)}
                                className="text-[10px] text-travel-error font-bold hover:underline"
                              >
                                Failed to send — Tap to retry
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                    <div ref={chatBottomRef} />
                  </div>

                  {/* Input Bar */}
                  <form onSubmit={handleSendMessage} className="flex gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Write a message to your travel group..."
                      maxLength={2000}
                      className="flex-1 bg-travel-subtle border border-travel rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-travel-primary focus:outline-none focus:border-travel-accent"
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || isSendingMsg}
                      className="btn-travel-primary px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </form>
                </div>
              )}

              {/* SUB-TAB 2: PRIVACY-FIRST LOCATION & SAFETY SHARING */}
              {groupSubTab === 'location' && myMembership && (
                <div className="space-y-4">
                  <div className="bg-travel-subtle border border-travel rounded-2xl p-4 space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-travel-primary">
                      <Lock className="w-4 h-4 text-travel-accent" />
                      Privacy & Consent Boundary
                    </div>
                    <p className="text-travel-secondary leading-relaxed">
                      Location sharing and safety alerts are <strong>OFF by default</strong> for every group. Only members of <strong>{activeGroup.name}</strong> can see your coordinates when toggled ON, and browser tracking updates only while this app remains open in the foreground.
                    </p>
                  </div>

                  {/* Per-Group Opt-In Toggles */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="bg-travel-subtle border border-travel rounded-2xl p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-travel-primary flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-travel-accent" />
                            Foreground Live Location
                          </div>
                          <p className="text-[11px] text-travel-secondary mt-0.5">
                            Visible only to members of this group while active.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleTogglePrivacy(
                              'shareLocationWithGroup',
                              !myMembership.shareLocationWithGroup
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl font-bold text-[11px] shrink-0 ${
                            myMembership.shareLocationWithGroup
                              ? 'btn-travel-primary'
                              : 'bg-travel-card border border-travel text-travel-secondary'
                          }`}
                        >
                          {myMembership.shareLocationWithGroup ? 'ON' : 'OFF'}
                        </button>
                      </div>

                      {myMembership.shareLocationWithGroup && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-travel">
                          <button
                            type="button"
                            onClick={() => setIsTrackingPaused((p) => !p)}
                            className="btn-travel-secondary px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1"
                          >
                            <PauseCircle className="w-3.5 h-3.5" />
                            {isTrackingPaused ? 'Resume Sharing' : 'Pause'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePrivacy('shareLocationWithGroup', false)}
                            className="px-2.5 py-1.5 rounded-lg border border-travel text-[11px] font-semibold text-travel-error hover:bg-travel-card flex items-center gap-1"
                          >
                            <StopCircle className="w-3.5 h-3.5" />
                            Stop & Clear DB Coords
                          </button>
                          {lastPushTimestamp && (
                            <span className="text-[10px] text-travel-muted font-mono ml-auto">
                              Synced {new Date(lastPushTimestamp).toLocaleTimeString()}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="bg-travel-subtle border border-travel rounded-2xl p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-travel-primary flex items-center gap-1.5">
                            <ShieldAlert className="w-3.5 h-3.5 text-travel-warning" />
                            Safety & SOS Alerts
                          </div>
                          <p className="text-[11px] text-travel-secondary mt-0.5">
                            Allow danger-zone warnings, 60s escalations, and manual SOS to alert this group in-app.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleTogglePrivacy(
                              'shareSafetyEventsWithGroup',
                              !myMembership.shareSafetyEventsWithGroup
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl font-bold text-[11px] shrink-0 ${
                            myMembership.shareSafetyEventsWithGroup
                              ? 'btn-travel-primary'
                              : 'bg-travel-card border border-travel text-travel-secondary'
                          }`}
                        >
                          {myMembership.shareSafetyEventsWithGroup ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      <p className="text-[10px] text-travel-muted pt-1">
                        Delivers real in-app notifications & safety feed messages to group members (external SMS unavailable).
                      </p>
                    </div>
                  </div>

                  {/* Group Location Map + Freshness Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-7">
                      <InteractiveMap
                        height="300px"
                        groupMemberMarkers={groupLocationMarkers}
                        visibleLayers={{
                          safeZones: false,
                          dangerZones: false,
                          recentAlerts: false,
                          route: false,
                          waypoints: false,
                          userLocation: true,
                          groupMembers: true,
                        }}
                        onLiveGpsChange={reportLiveGpsUpdate}
                      />
                    </div>
                    <div className="md:col-span-5 space-y-2 max-h-[300px] overflow-y-auto pr-1">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-travel-muted">
                        Member Location Status
                      </h4>
                      {(activeGroup.members || []).map((mem) => {
                        const fresh = formatFreshness(mem.location);
                        return (
                          <div
                            key={mem.userId}
                            className="bg-travel-subtle border border-travel rounded-xl p-3 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-travel-primary truncate">
                                {mem.name} {String(mem.userId) === myUserId ? '(You)' : ''}
                              </span>
                              {!mem.shareLocationWithGroup ? (
                                <span className="text-[10px] text-travel-muted bg-travel-card px-2 py-0.5 rounded border border-travel">
                                  Not Shared
                                </span>
                              ) : fresh.stale ? (
                                <span className="text-[10px] text-travel-warning bg-travel-warning-soft px-2 py-0.5 rounded border border-travel font-semibold">
                                  Stale • {fresh.label}
                                </span>
                              ) : (
                                <span className="text-[10px] text-travel-success bg-travel-success-soft px-2 py-0.5 rounded border border-travel font-semibold">
                                  {fresh.label}
                                </span>
                              )}
                            </div>
                            {mem.shareLocationWithGroup && mem.location?.lat != null && (
                              <div className="text-[10px] font-mono text-travel-muted">
                                {Number(mem.location.lat).toFixed(4)}, {Number(mem.location.lng).toFixed(4)}
                                {mem.location.accuracy ? ` (±${mem.location.accuracy}m)` : ''}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-TAB 3: MEMBERS & INVITES */}
              {groupSubTab === 'members' && (
                <div className="space-y-4">
                  {(myMembership?.role === 'owner' || myMembership?.role === 'admin') && (
                    <form
                      onSubmit={handleInviteMember}
                      className="bg-travel-subtle border border-travel rounded-2xl p-4 space-y-3 text-xs"
                    >
                      <label className="block font-bold text-travel-primary">
                        Invite Registered TripMate User by Email
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          required
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="traveler@example.com"
                          className="flex-1 bg-travel-card border border-travel rounded-xl px-3 py-2 text-travel-primary"
                        />
                        <button
                          type="submit"
                          disabled={isInviting}
                          className="btn-travel-primary px-4 py-2 rounded-xl font-bold shrink-0"
                        >
                          {isInviting ? 'Inviting...' : 'Send Invite'}
                        </button>
                      </div>

                      {inviteTokenDisplay && (
                        <div className="bg-travel-card border border-travel rounded-xl p-3 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-travel-success">
                              Invite created for {inviteTokenDisplay.email}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(inviteTokenDisplay.token);
                                addToast('Invite token copied.', 'info');
                              }}
                              className="text-travel-accent font-bold inline-flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" /> Copy Token
                            </button>
                          </div>
                          <p className="text-[11px] text-travel-muted font-mono break-all">
                            One-time backup token: {inviteTokenDisplay.token}
                          </p>
                        </div>
                      )}
                    </form>
                  )}

                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-travel-muted">
                      Active Members ({activeGroup.members?.length || 0})
                    </h4>
                    {(activeGroup.members || []).map((m) => {
                      const isOwnerOrAdmin =
                        myMembership?.role === 'owner' || myMembership?.role === 'admin';
                      const canRemove =
                        isOwnerOrAdmin && m.role !== 'owner' && String(m.userId) !== myUserId;
                      return (
                        <div
                          key={m.userId}
                          className="bg-travel-subtle border border-travel rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-travel-primary truncate">
                              {m.name} {String(m.userId) === myUserId ? '(You)' : ''}
                            </div>
                            <div className="text-[11px] text-travel-muted truncate">
                              Role: {m.role} {m.homeCity ? `• ${m.homeCity}` : ''}
                            </div>
                          </div>
                          {canRemove && (
                            <button
                              type="button"
                              onClick={() => handleRemoveOrLeave(m.userId, false)}
                              className="text-travel-error hover:underline font-semibold text-[11px] shrink-0"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {(activeGroup.pendingInvitations || []).length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-travel">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-travel-muted">
                        Pending Invitations
                      </h4>
                      {activeGroup.pendingInvitations.map((inv) => (
                        <div
                          key={inv.id}
                          className="bg-travel-subtle border border-travel rounded-xl p-3 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-semibold text-travel-primary">
                              {inv.invitedUserName || inv.invitedEmail} ({inv.invitedEmail})
                            </div>
                            <div className="text-[10px] text-travel-muted">
                              Expires {new Date(inv.expiresAt).toLocaleDateString()}
                            </div>
                          </div>
                          {(myMembership?.role === 'owner' || myMembership?.role === 'admin') && (
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="text-travel-error font-semibold text-[11px] hover:underline"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CREATE TRAVEL GROUP MODAL */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setIsCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateGroup}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-travel-card border border-travel rounded-2xl p-5 space-y-4 shadow-travel-elevated"
          >
            <div className="flex items-center justify-between border-b border-travel pb-3">
              <h3 className="text-base font-bold text-travel-primary">Create Travel Group</h3>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-lg bg-travel-subtle text-travel-secondary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Group Name *</label>
                <input
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g., Jaipur Rail Crew"
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Description</label>
                <textarea
                  rows={2}
                  value={createForm.description}
                  onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Meeting timings, station coach info, emergency notes..."
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-travel-secondary mb-1">Link a Trip (Optional)</label>
                <select
                  value={createForm.linkedJourneyId}
                  onChange={(e) => setCreateForm((p) => ({ ...p, linkedJourneyId: e.target.value }))}
                  className="w-full bg-travel-subtle border border-travel rounded-xl px-3 py-2 text-travel-primary"
                >
                  <option value="">No linked trip</option>
                  {journeys.map((j) => (
                    <option key={j.id || j._id} value={j.id || j._id}>
                      {j.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-travel">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="btn-travel-secondary px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating}
                className="btn-travel-primary px-4 py-2 rounded-xl text-xs font-bold"
              >
                {isCreating ? 'Creating...' : 'Create Group'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
