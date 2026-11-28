// Site photos: files in public/uploads, paths stored comma separated in stasiun.photo_shelter.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pool from '../config/database.js';
import logger from '../utils/logger.js';
import { sendFailure } from '../utils/response.js';
import { imageExtension } from '../utils/imageType.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '../public');
const UPLOADS_DIR = path.join(PUBLIC_DIR, 'uploads');

const toPhotoList = (value) => (value ? value.split(',').filter((p) => p.trim()) : []);

/** Returns the station row, or undefined when the code is unknown. */
const findStationPhotos = async (code) => {
  const [rows] = await pool.query('SELECT photo_shelter FROM stasiun WHERE kode_stasiun = ?', [code]);
  return rows[0];
};

const savePhotoList = (code, value) =>
  pool.query('UPDATE stasiun SET photo_shelter = ? WHERE kode_stasiun = ?', [value, code]);

/** Absolute path of a stored photo, or null if it would fall outside the uploads directory. */
const resolveUploadPath = (photoPath) => {
  const filePath = path.join(PUBLIC_DIR, photoPath);
  return filePath.startsWith(UPLOADS_DIR + path.sep) ? filePath : null;
};

const deleteUpload = (photoPath) => {
  const filePath = resolveUploadPath(photoPath);
  if (!filePath) {
    logger.warn(`Not deleting a file outside the uploads directory: ${photoPath}`);
  } else if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    logger.info(`File deleted from disk: ${filePath}`);
  } else {
    logger.warn(`File not found on disk: ${filePath}, updating DB anyway`);
  }
};

export const uploadSitePhoto = async (req, res) => {
  try {
    const { code } = req.params;
    if (!code) return sendFailure(res, 400, 'Station code is required');
    if (!req.file) return sendFailure(res, 400, 'No photo file provided');

    // The content decides what is accepted; the client's MIME type and name are not trusted.
    const extension = imageExtension(req.file.buffer, req.file.originalname);
    if (!extension) return sendFailure(res, 400, 'Only JPG, PNG, GIF or WEBP images are allowed');

    const station = await findStationPhotos(code);
    if (!station) return sendFailure(res, 404, 'Station not found');

    const fileName = `site_${code}_${Date.now()}${extension}`;
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOADS_DIR, fileName), req.file.buffer);

    const photoPath = `/uploads/${fileName}`;
    const allPhotos = [...toPhotoList(station.photo_shelter), photoPath].join(',');
    await savePhotoList(code, allPhotos);

    logger.info(`<- [POST] /uploadSitePhoto: Success - Photo saved as ${fileName}`);
    res.json({ success: true, message: 'Site photo uploaded successfully', data: { photoPath, allPhotos } });
  } catch (error) {
    logger.error(`<- [POST] /uploadSitePhoto: Error for code ${req.params.code}`, { error: error.message });
    sendFailure(res, 500, 'Failed to upload site photo', { error: error.message });
  }
};

export const deleteSitePhoto = async (req, res) => {
  try {
    const { code } = req.params;
    const photoPath = req.body?.photoPath;
    logger.info(`-> [DELETE] /deleteSitePhoto: Initiated for code: ${code}, path: ${photoPath}`);
    if (!code) return sendFailure(res, 400, 'Station code is required');
    if (typeof photoPath !== 'string' || !photoPath) return sendFailure(res, 400, 'photoPath is required');

    const station = await findStationPhotos(code);
    if (!station) return sendFailure(res, 404, 'Station not found');
    if (!station.photo_shelter) return sendFailure(res, 400, 'No photos to delete');

    // Only a photo listed for this station may be removed.
    const photos = toPhotoList(station.photo_shelter);
    if (!photos.includes(photoPath)) return sendFailure(res, 404, 'Photo not found for this station');

    deleteUpload(photoPath);
    const remaining = photos.filter((p) => p !== photoPath);
    const remainingPhotos = remaining.length > 0 ? remaining.join(',') : null;
    await savePhotoList(code, remainingPhotos);

    res.json({ success: true, message: 'Site photo deleted successfully', data: { remainingPhotos } });
  } catch (error) {
    logger.error(`<- [DELETE] /deleteSitePhoto: Error for code ${req.params.code}`, { error: error.message });
    sendFailure(res, 500, 'Failed to delete site photo', { error: error.message });
  }
};
