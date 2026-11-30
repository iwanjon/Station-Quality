import { Router } from 'express';
import { getPublicSummary } from '../controllers/qc.controller.js';
import { validateUpstreamParams } from '../middlewares/validateParams.js';

const router = Router();
validateUpstreamParams(router);

router.get('/summary/:date', getPublicSummary);

export default router;
