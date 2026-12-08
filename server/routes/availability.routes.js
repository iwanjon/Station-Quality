import { Router } from 'express';
import {
  getAllStationAvailability,
  getStationAvailabilityByCode,
} from '../controllers/stasiunAvailability.controller.js';
import { validateUpstreamParams } from '../middlewares/validateParams.js';

const router = Router();
validateUpstreamParams(router);

router.get('/', getAllStationAvailability);
router.get('/:stationCode', getStationAvailabilityByCode);

export default router;
