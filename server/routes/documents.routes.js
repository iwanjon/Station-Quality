import { Router } from 'express';
import { requirePermissions } from '../middlewares/auth.js';
import { documentUpload } from '../middlewares/uploads.js';
import {
  getDocumentsByStationCode,
  uploadDocument,
  updateDocumentDescription,
  deleteDocument,
  downloadDocument,
} from '../controllers/documents.controller.js';

const router = Router();

router.get('/:code/documents', getDocumentsByStationCode);
// Reading is open to every signed-in user; changes need a permission.
router.post('/:code/documents', requirePermissions('station_document:upload'), documentUpload, uploadDocument);
router.patch('/:code/documents/:documentId', requirePermissions('station_document:update'), updateDocumentDescription);
router.delete('/:code/documents/:documentId', requirePermissions('station_document:delete'), deleteDocument);
router.get('/:code/documents/:documentId/download', downloadDocument);

export default router;
