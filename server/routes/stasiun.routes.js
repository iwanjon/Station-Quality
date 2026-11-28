import { Router } from 'express';
import { requirePermissions } from '../middlewares/auth.js';
import { csvUpload, photoUpload } from '../middlewares/uploads.js';
import {
  getAllStasiun,
  getAllStasiunCodes,
  getStasiunByCode,
  updateStasiunByCode,
  getForeignKeyOptions,
  getRecentUpdates,
} from '../controllers/stasiun.controller.js';
import { importStationsFromCSV } from '../controllers/stationImport.controller.js';
import { uploadSitePhoto, deleteSitePhoto } from '../controllers/stationPhoto.controller.js';

const router = Router();

router.get('/', getAllStasiun);
router.get('/codes', getAllStasiunCodes);
router.get('/foreign-key-options', getForeignKeyOptions);
router.get('/bycode', getStasiunByCode); // ?code=XXX
router.get('/recent-updates', getRecentUpdates);

// SECURITY: only the update route checks a permission (finding S6).
router.put('/:code', requirePermissions('station:update'), updateStasiunByCode);
router.post('/import-csv', csvUpload, importStationsFromCSV);
router.post('/:code/upload-photo', photoUpload, uploadSitePhoto);
router.delete('/:code/photo', deleteSitePhoto);

export default router;
