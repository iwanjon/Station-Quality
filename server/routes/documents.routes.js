import { Router } from 'express';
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
router.post('/:code/documents', documentUpload, uploadDocument);
router.patch('/:code/documents/:documentId', updateDocumentDescription);
router.delete('/:code/documents/:documentId', deleteDocument);
router.get('/:code/documents/:documentId/download', downloadDocument);

export default router;
