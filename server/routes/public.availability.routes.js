import { Router } from 'express';
import { getAllStationAvailability } from '../controllers/stasiunAvailability.controller.js';

const router = Router();

// Only the all-station list is anonymous.
router.get('/', getAllStationAvailability);

export default router;
