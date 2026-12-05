import express from 'express';
import { protect } from '../middleware/auth.js';
import {
  getMyGroups,
  createGroup,
  getGroupById,
  updateGroup,
  inviteMember,
  revokeInvitation,
  respondToInvitation,
  removeMemberOrLeave,
  updateMemberPrivacy,
  updateMemberLocation,
  stopAllLocationSharing,
  getGroupMessages,
  postGroupMessage,
  broadcastSafetyEventToConsentedGroups,
  getMyNotifications,
  markNotificationsRead,
} from '../controllers/groupController.js';

const router = express.Router();

// Strictly protect all group & privacy endpoints
router.use(protect);

router.get('/notifications/me', getMyNotifications);
router.put('/notifications/read', markNotificationsRead);
router.post('/invitations/respond', respondToInvitation);
router.post('/stop-all-location-sharing', stopAllLocationSharing);
router.post('/safety-broadcast', broadcastSafetyEventToConsentedGroups);

router.route('/').get(getMyGroups).post(createGroup);
router.route('/:groupId').get(getGroupById).put(updateGroup);
router.post('/:groupId/invite', inviteMember);
router.delete('/:groupId/invitations/:invitationId', revokeInvitation);
router.delete('/:groupId/members/:memberId', removeMemberOrLeave);
router.put('/:groupId/privacy', updateMemberPrivacy);
router.put('/:groupId/location', updateMemberLocation);
router.route('/:groupId/messages').get(getGroupMessages).post(postGroupMessage);

export default router;
