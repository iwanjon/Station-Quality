// Multer configuration for every upload. Files are held in memory.
import multer from 'multer';
import { sendFailure } from '../utils/response.js';

const MEGABYTE = 1024 * 1024;

/** @param {(file: object) => (Error|null)} validate  returns the reason to reject a file */
const memoryUpload = (limits, validate) =>
  multer({
    storage: multer.memoryStorage(),
    limits,
    fileFilter: (req, file, cb) => {
      const error = validate(file);
      if (error) return cb(error);
      cb(null, true);
    },
  });

// Errors of the two uploads below reach the global error handler.
export const csvUpload = memoryUpload({ fileSize: 10 * MEGABYTE }, (file) =>
  file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')
    ? null
    : new Error('Only CSV files are allowed')
).single('csvFile');

// First filter only. The controller checks the actual file content.
export const photoUpload = memoryUpload({ fileSize: 5 * MEGABYTE }, (file) =>
  file.mimetype.startsWith('image/') ? null : new Error('Only image files are allowed')
).single('photo');

const OFFICE = 'application/vnd.openxmlformats-officedocument';

// Allowed document extensions with the MIME types accepted for each.
const DOCUMENT_TYPES = {
  '.pdf': ['application/pdf'],
  '.doc': ['application/msword'],
  '.docx': [`${OFFICE}.wordprocessingml.document`],
  '.xls': ['application/vnd.ms-excel'],
  '.xlsx': [`${OFFICE}.spreadsheetml.sheet`],
  '.ppt': ['application/vnd.ms-powerpoint'],
  '.pptx': [`${OFFICE}.presentationml.presentation`],
  '.txt': ['text/plain'],
  '.csv': ['text/csv', 'application/vnd.ms-excel'],
  '.xml': ['application/xml', 'text/xml'],
};

const extensionOf = (filename) => {
  const dot = filename.lastIndexOf('.');
  return dot < 0 ? '' : filename.slice(dot).toLowerCase();
};

const parseDocument = memoryUpload({ fileSize: 10 * MEGABYTE, files: 1 }, (file) => {
  const mimeTypes = DOCUMENT_TYPES[extensionOf(file.originalname)];
  if (!mimeTypes) return new Error('Jenis file tidak diizinkan');
  if (!mimeTypes.includes(file.mimetype)) return new Error('MIME type tidak sesuai dengan extension file');
  return null;
}).single('file');

/** Document upload that answers its own errors with a 4xx. */
export const documentUpload = (req, res, next) => {
  parseDocument(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      return error.code === 'LIMIT_FILE_SIZE'
        ? sendFailure(res, 413, 'Ukuran file maksimal 10 MB')
        : sendFailure(res, 400, `Upload file gagal: ${error.message}`);
    }
    sendFailure(res, 400, error.message || 'File tidak valid');
  });
};
