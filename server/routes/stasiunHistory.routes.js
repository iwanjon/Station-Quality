import { Router } from 'express';
import { requirePermissions } from '../middlewares/auth.js';
import {
  getAllStationHistory,
  getStationHistoryByCode,
  getStationHistoryById,
  updateStationHistoryById,
  getResponseImageHistoryById,
} from '../controllers/stasiunHistory.controller.js';

const router = Router();

router.get('/', getAllStationHistory);
router.get('/bycode', getStationHistoryByCode); // ?code=XXX
router.get('/station/:id', getStationHistoryById); // stasiun_id
router.put('/station/:id', requirePermissions('station_history:update', false), updateStationHistoryById);
router.get('/:id/response', getResponseImageHistoryById); // history_id

export default router;
