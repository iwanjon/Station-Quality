// Station documents: rows in `documents`, files managed by documentStorage.service.js.
import path from 'path';
import { Stasiun, Document } from '../models/index.js';
import logger from '../utils/logger.js';
import { sendFailure } from '../utils/response.js';
import {
  resolveStoredPath,
  newStoredPath,
  saveFile,
  removeFile,
  fileExists,
} from '../services/documentStorage.service.js';

const PUBLIC_COLUMNS = ['document_id', 'file_name', 'description', 'uploaded_at'];
const MAX_NAME_ATTEMPTS = 5;
const STATION_NOT_FOUND = 'Stasiun tidak ditemukan';
const DOCUMENT_NOT_FOUND = 'Dokumen tidak ditemukan pada stasiun tersebut';

const logFailure = (label, error, context) =>
  logger.error(label, { ...context, message: error.message, stack: error.stack });

const findStationId = async (code) => {
  const station = await Stasiun.findOne({ attributes: ['stasiun_id'], where: { kode_stasiun: code }, raw: true });
  return station?.stasiun_id ?? null;
};

/** The document, only if it belongs to the station with this code. */
const findStationDocument = (code, documentId) =>
  Document.findOne({
    attributes: ['document_id', 'file_name', 'file_path'],
    where: { document_id: documentId },
    include: [{ model: Stasiun, as: 'station', attributes: [], where: { kode_stasiun: code }, required: true }],
    raw: true,
  });

const findPublicDocument = (documentId) =>
  Document.findOne({ attributes: PUBLIC_COLUMNS, where: { document_id: documentId }, raw: true });

/** `name.ext`, or `name (n).ext` with the first n not yet used by the station. */
const uniqueDisplayName = async (stationId, originalName) => {
  const rows = await Document.findAll({ attributes: ['file_name'], where: { stasiun_id: stationId }, raw: true });
  const used = new Set(rows.map((row) => row.file_name.toLowerCase()));

  const extension = path.extname(originalName);
  const baseName = path.basename(originalName, extension);
  let candidate = originalName;
  for (let n = 1; used.has(candidate.toLowerCase()); n += 1) {
    candidate = `${baseName} (${n})${extension}`;
  }
  return candidate;
};

/** Inserts the row, picking a new name if a concurrent upload took it first. Returns the id. */
const insertDocument = async (stationId, originalName, description, filePath) => {
  for (let attempt = 1; ; attempt += 1) {
    const displayName = await uniqueDisplayName(stationId, originalName);
    try {
      const document = await Document.create({
        stasiun_id: stationId,
        file_name: displayName,
        description: description || null,
        file_path: filePath,
      });
      return document.document_id;
    } catch (error) {
      if (error.parent?.code !== 'ER_DUP_ENTRY' || attempt === MAX_NAME_ATTEMPTS) throw error;
    }
  }
};

// GET /api/stasiun/:code/documents
export const getDocumentsByStationCode = async (req, res) => {
  const { code } = req.params;
  try {
    const stationId = await findStationId(code);
    if (!stationId) return sendFailure(res, 404, STATION_NOT_FOUND);

    const rows = await Document.findAll({
      attributes: PUBLIC_COLUMNS,
      where: { stasiun_id: stationId },
      order: [['uploaded_at', 'DESC'], ['document_id', 'DESC']],
      raw: true,
    });
    res.json({ success: true, data: rows, message: 'Dokumen stasiun berhasil diambil' });
  } catch (error) {
    logFailure('GET station documents failed', error, { code });
    sendFailure(res, 500, 'Gagal mengambil dokumen stasiun');
  }
};

// POST /api/stasiun/:code/documents
export const uploadDocument = async (req, res) => {
  const { code } = req.params;
  if (!req.file) return sendFailure(res, 400, 'File dokumen wajib diunggah');

  const originalName = path.basename(req.file.originalname.replace(/\0/g, ''));
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
  let storedPath = null;

  try {
    const stationId = await findStationId(code);
    if (!stationId) return sendFailure(res, 404, STATION_NOT_FOUND);

    storedPath = newStoredPath(originalName);
    await saveFile(storedPath, req.file.buffer);
    const documentId = await insertDocument(stationId, originalName, description, storedPath);

    res.status(201).json({
      success: true,
      data: await findPublicDocument(documentId),
      message: 'Dokumen berhasil diunggah',
    });
  } catch (error) {
    if (storedPath) {
      await removeFile(storedPath).catch((cleanupError) =>
        logFailure('Failed to cleanup document after upload error', cleanupError, { filePath: storedPath }));
    }
    logFailure('POST station document failed', error, { code });
    sendFailure(res, 500, 'Gagal mengunggah dokumen');
  }
};

// PATCH /api/stasiun/:code/documents/:documentId
export const updateDocumentDescription = async (req, res) => {
  const { code, documentId } = req.params;
  if (typeof req.body.description !== 'string') {
    return sendFailure(res, 400, 'Description wajib berupa string');
  }
  const description = req.body.description.trim();

  try {
    const document = await findStationDocument(code, documentId);
    if (!document) return sendFailure(res, 404, DOCUMENT_NOT_FOUND);

    await Document.update(
      { description: description || null },
      { where: { document_id: document.document_id } }
    );

    res.json({
      success: true,
      data: await findPublicDocument(document.document_id),
      message: 'Deskripsi dokumen berhasil diperbarui',
    });
  } catch (error) {
    logFailure('PATCH station document description failed', error, { code, documentId });
    sendFailure(res, 500, 'Gagal memperbarui deskripsi dokumen');
  }
};

// DELETE /api/stasiun/:code/documents/:documentId
export const deleteDocument = async (req, res) => {
  const { code, documentId } = req.params;
  try {
    const document = await findStationDocument(code, documentId);
    if (!document) return sendFailure(res, 404, DOCUMENT_NOT_FOUND);

    await removeFile(document.file_path);
    await Document.destroy({ where: { document_id: document.document_id } });

    res.json({ success: true, message: 'Dokumen berhasil dihapus' });
  } catch (error) {
    logFailure('DELETE station document failed', error, { code, documentId });
    sendFailure(res, 500, 'Gagal menghapus dokumen');
  }
};

// GET /api/stasiun/:code/documents/:documentId/download
export const downloadDocument = async (req, res) => {
  const { code, documentId } = req.params;
  const fail = (error) => {
    logFailure('GET station document download failed', error, { code, documentId });
    sendFailure(res, 500, 'Gagal mengunduh dokumen');
  };

  try {
    const document = await findStationDocument(code, documentId);
    if (!document) return sendFailure(res, 404, DOCUMENT_NOT_FOUND);

    const absolutePath = resolveStoredPath(document.file_path);
    if (!(await fileExists(absolutePath))) {
      return sendFailure(res, 404, 'File dokumen tidak ditemukan di storage');
    }

    res.download(absolutePath, document.file_name, (error) => {
      if (error && !res.headersSent) fail(error);
    });
  } catch (error) {
    fail(error);
  }
};
