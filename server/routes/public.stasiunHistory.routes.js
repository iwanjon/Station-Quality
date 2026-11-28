import { Router } from 'express';
import { getAllStationHistory } from '../controllers/stasiunHistory.controller.js';

const router = Router();

router.get('/', getAllStationHistory);

export default router;
