import { Router } from 'express';
import { requirePermissions } from '../middlewares/auth.js';
import {
  getAllStationHistory,
  getStationHistoryByCode,
  getStationHistoryById,
  updateStationHistoryById,
  getResponseImageHistoryById,
  downloadStationMetadata,
} from '../controllers/stasiunHistory.controller.js';
import { validateUpstreamParams } from '../middlewares/validateParams.js';

const router = Router();
validateUpstreamParams(router); // :code reaches history_app's URL

router.get('/', getAllStationHistory);
router.get('/bycode', getStationHistoryByCode); // ?code=XXX
router.get('/station/:id', getStationHistoryById); // stasiun_id
router.put('/station/:id', requirePermissions('station_history:update', false), updateStationHistoryById);
router.get('/:id/response', getResponseImageHistoryById); // history_id
router.get('/metadata/:code/:format', downloadStationMetadata); // format: sc3ml | stationxml

export default router;
