// Station documents: rows in `documents`, files managed by documentStorage.service.js.
import path from 'path';
import pool from '../config/database.js';
import logger from '../utils/logger.js';
import { sendFailure } from '../utils/response.js';
import {
  resolveStoredPath,
  newStoredPath,
  saveFile,
  removeFile,
  fileExists,
} from '../services/documentStorage.service.js';

const PUBLIC_COLUMNS = 'document_id, file_name, description, uploaded_at';
const MAX_NAME_ATTEMPTS = 5;
const STATION_NOT_FOUND = 'Stasiun tidak ditemukan';
const DOCUMENT_NOT_FOUND = 'Dokumen tidak ditemukan pada stasiun tersebut';

const logFailure = (label, error, context) =>
  logger.error(label, { ...context, message: error.message, stack: error.stack });

const findStationId = async (code) => {
  const [rows] = await pool.query('SELECT stasiun_id FROM stasiun WHERE kode_stasiun = ? LIMIT 1', [code]);
  return rows[0]?.stasiun_id ?? null;
};

/** The document, only if it belongs to the station with this code. */
const findStationDocument = async (code, documentId) => {
  const [rows] = await pool.query(
    `SELECT d.document_id, d.file_name, d.file_path
     FROM documents d
     INNER JOIN stasiun s ON s.stasiun_id = d.stasiun_id
     WHERE s.kode_stasiun = ? AND d.document_id = ?
     LIMIT 1`,
    [code, documentId]
  );
  return rows[0] ?? null;
};

const findPublicDocument = async (documentId) => {
  const [rows] = await pool.query(
    `SELECT ${PUBLIC_COLUMNS} FROM documents WHERE document_id = ? LIMIT 1`,
    [documentId]
  );
  return rows[0];
};

/** `name.ext`, or `name (n).ext` with the first n not yet used by the station. */
const uniqueDisplayName = async (stationId, originalName) => {
  const [rows] = await pool.query('SELECT file_name FROM documents WHERE stasiun_id = ?', [stationId]);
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
      const [result] = await pool.query(
        'INSERT INTO documents (stasiun_id, file_name, description, file_path) VALUES (?, ?, ?, ?)',
        [stationId, displayName, description || null, filePath]
      );
      return result.insertId;
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY' || attempt === MAX_NAME_ATTEMPTS) throw error;
    }
  }
};

// GET /api/stasiun/:code/documents
export const getDocumentsByStationCode = async (req, res) => {
  const { code } = req.params;
  try {
    const stationId = await findStationId(code);
    if (!stationId) return sendFailure(res, 404, STATION_NOT_FOUND);

    const [rows] = await pool.query(
      `SELECT ${PUBLIC_COLUMNS} FROM documents WHERE stasiun_id = ?
       ORDER BY uploaded_at DESC, document_id DESC`,
      [stationId]
    );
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

    await pool.query('UPDATE documents SET description = ? WHERE document_id = ?', [
      description || null,
      document.document_id,
    ]);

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
    await pool.query('DELETE FROM documents WHERE document_id = ?', [document.document_id]);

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
