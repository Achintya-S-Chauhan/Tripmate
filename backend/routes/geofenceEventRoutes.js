import express from 'express';
import {
  getGeofenceEvents,
  createGeofenceEvent,
  clearGeofenceEvents,
} from '../controllers/geofenceEventController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);

router.route('/').get(getGeofenceEvents).post(createGeofenceEvent).delete(clearGeofenceEvents);

export default router;
