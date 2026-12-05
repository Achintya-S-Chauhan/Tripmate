import express from 'express';
import {
  getDangerZones,
  createDangerZone,
  updateDangerZone,
  deleteDangerZone,
} from '../controllers/dangerZoneController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);

router.route('/').get(getDangerZones).post(createDangerZone);
router.route('/:id').put(updateDangerZone).delete(deleteDangerZone);

export default router;
