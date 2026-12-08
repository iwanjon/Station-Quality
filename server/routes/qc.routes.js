import { Router } from 'express';
import {
  getSiteDetail,
  getSevenDaySummary,
  getSevenDayDetail,
  getDetail,
  getSummary,
  getSummaryForStation,
} from '../controllers/qc.controller.js';
import { validateUpstreamParams } from '../middlewares/validateParams.js';

const router = Router();
validateUpstreamParams(router);

// Order matters: the 7days routes must come before the parameterised ones.
router.get('/site/detail/:code', getSiteDetail);
router.get('/summary/7days/:stationCode', getSevenDaySummary);
router.get('/data/detail/7days/:stationId', getSevenDayDetail);
router.get('/data/detail/:stationId/:date', getDetail);
router.get('/summary/:date', getSummary);
router.get('/summary/:date/:code', getSummaryForStation);

export default router;
