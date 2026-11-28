// Station listing, lookup and update.
import pool from '../config/database.js';
import logger from '../utils/logger.js';
import { sendFailure } from '../utils/response.js';
import {
  SELECT_STATIONS,
  SELECT_ACTIVE_STATIONS,
  SELECT_STATION_BY_CODE,
  SELECT_UPDATED_STATION,
  SELECT_STATIONS_WITH_SENSORS,
} from '../queries/station.queries.js';
import { REFERENCES, EXACT_MATCH, findOrCreateReference } from '../services/stationReference.service.js';
import { PROTECTED_FIELDS, findInvalidFields } from '../services/stationUpdate.service.js';

/** Builds a handler that answers with the raw rows of `query`. */
const listStations = (label, query) => async (req, res) => {
  try {
    logger.info(`-> [GET] /${label}: Initiated`);
    const [rows] = await pool.query(query);
    logger.info(`<- [GET] /${label}: Success. Fetched ${rows.length} records.`);
    res.json(rows);
  } catch (error) {
    logger.error(`<- [GET] /${label}: DB Error occurred`, { error: error.message, stack: error.stack });
    res.status(500).json({ error: 'Gagal ambil data stasiun' });
  }
};

export const getAllStasiun = listStations('getAllStasiun', SELECT_STATIONS);
export const getAllActiveStasiun = listStations('getAllActiveStasiun', SELECT_ACTIVE_STATIONS);
export const getAllStasiunWithSensor = listStations('getAllStasiunWithSensor', SELECT_STATIONS_WITH_SENSORS);

export const getAllStasiunCodes = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT kode_stasiun FROM stasiun ORDER BY kode_stasiun');
    res.json({ success: true, data: rows, message: 'Data kode stasiun berhasil diambil' });
  } catch (error) {
    logger.error('<- [GET] /getAllStasiunCodes: DB Error occurred', { error: error.message });
    sendFailure(res, 500, 'Gagal ambil data kode stasiun', { error: error.message });
  }
};

/** Names accepted by the CSV import and the edit form. */
export const getForeignKeyOptions = async (req, res) => {
  const namesOf = async ({ table, nameColumn }) => {
    const [rows] = await pool.query(`SELECT ${nameColumn} FROM ${table} ORDER BY ${nameColumn}`);
    return rows.map((row) => row[nameColumn]);
  };

  try {
    const data = {
      provinces: await namesOf(REFERENCES.provinsi),
      upts: await namesOf(REFERENCES.upt),
      networks: await namesOf(REFERENCES.jaringan),
    };
    res.json({ success: true, data, message: 'Foreign key options fetched successfully' });
  } catch (error) {
    logger.error('<- [GET] /getForeignKeyOptions: Error fetching options', { error: error.message });
    res.status(500).json({ success: false, error: 'Failed to fetch foreign key options' });
  }
};

export const getStasiunByCode = async (req, res) => {
  try {
    const { code } = req.query;
    if (!code) return sendFailure(res, 400, 'Station code is required');

    const [rows] = await pool.query(SELECT_STATION_BY_CODE, [code]);
    if (rows.length === 0) {
      logger.warn(`<- [GET] /getStasiunByCode: Not Found - No stasiun found with code: ${code}`);
      return sendFailure(res, 404, 'Stasiun tidak ditemukan');
    }

    res.json({ success: true, data: rows[0], message: 'Data stasiun berhasil diambil' });
  } catch (error) {
    logger.error(`<- [GET] /getStasiunByCode: Error retrieving data for code: ${req.query.code}`, { error: error.message });
    sendFailure(res, 500, 'Gagal mengambil data stasiun', { error: error.message });
  }
};

// Order in which missing reference rows are created.
const UPDATE_REFERENCES = [REFERENCES.provinsi, REFERENCES.jaringan, REFERENCES.upt];

/** Replaces the reference names in a validated payload with their ids. */
const resolveReferenceNames = async (payload) => {
  const data = { ...payload };
  for (const reference of UPDATE_REFERENCES) {
    const name = data[reference.field];
    if (name) {
      data[reference.idColumn] = await findOrCreateReference(pool, reference, name, EXACT_MATCH);
      delete data[reference.field];
    }
  }
  return data;
};

export const updateStasiunByCode = async (req, res) => {
  try {
    const { code } = req.params;
    logger.info(`-> [PUT/PATCH] /updateStasiunByCode: Initiated for code: ${code}`);
    if (!code) return sendFailure(res, 400, 'Station code is required');

    // Validate before anything is written: names resolved below may create reference rows.
    const invalid = findInvalidFields(req.body);
    if (invalid.length > 0) {
      logger.warn(`<- [PUT/PATCH] /updateStasiunByCode: Rejected fields for code: ${code}`, { invalid });
      return sendFailure(res, 400, `Invalid field(s): ${invalid.join(', ')}`);
    }

    const data = await resolveReferenceNames(req.body);
    const columns = Object.keys(data).filter((key) => !PROTECTED_FIELDS.has(key));
    if (columns.length === 0) {
      logger.warn(`<- [PUT/PATCH] /updateStasiunByCode: Failed - No valid fields to update for code: ${code}`);
      return sendFailure(res, 400, 'No valid fields to update');
    }

    // Column names are safe to interpolate: findInvalidFields allows only EDITABLE_COLUMNS.
    const setClause = columns.map((column) => `${column} = ?`).join(', ');
    const [result] = await pool.query(
      `UPDATE stasiun SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE kode_stasiun = ?`,
      [...columns.map((column) => data[column]), code]
    );
    if (result.affectedRows === 0) {
      logger.warn(`<- [PUT/PATCH] /updateStasiunByCode: Not Found - Station code ${code} does not exist`);
      return sendFailure(res, 404, 'Stasiun tidak ditemukan');
    }

    const [updatedRows] = await pool.query(SELECT_UPDATED_STATION, [code]);
    logger.info(`<- [PUT/PATCH] /updateStasiunByCode: Success - Data updated for code: ${code}`);
    res.json({ success: true, data: updatedRows[0], message: 'Data stasiun berhasil diperbarui' });
  } catch (error) {
    logger.error(`<- [PUT/PATCH] /updateStasiunByCode: Error updating code ${req.params.code}`, { error: error.message, stack: error.stack });
    sendFailure(res, 500, 'Gagal memperbarui data stasiun', { error: error.message });
  }
};

/** The five most recently updated stations, for the dashboard. */
export const getRecentUpdates = async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT kode_stasiun FROM stasiun ORDER BY updated_at DESC LIMIT 5');
    res.json({ success: true, data: rows, message: 'Data update terkini berhasil diambil' });
  } catch (error) {
    logger.error('<- [GET] /getRecentUpdates: DB Error occurred', { error: error.message });
    sendFailure(res, 500, 'Gagal ambil data update terkini', { error: error.message });
  }
};
