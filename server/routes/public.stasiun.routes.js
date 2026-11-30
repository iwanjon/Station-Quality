import { Router } from 'express';
import {
  getAllStasiun,
  getAllStasiunWithSensor,
  getAllActiveStasiun,
  getRecentUpdates,
} from '../controllers/stasiun.controller.js';

const router = Router();

router.get('/', getAllStasiun);
router.get('/sensor', getAllStasiunWithSensor);
router.get('/active', getAllActiveStasiun);
router.get('/recent-updates', getRecentUpdates);

export default router;
