// Station listing, lookup and update.
import { literal } from 'sequelize';
import { Stasiun } from '../models/index.js';
import logger from '../utils/logger.js';
import { sendFailure } from '../utils/response.js';
import { isScalar } from '../utils/validators.js';
import {
  findStations,
  findActiveStations,
  findStationByCode,
  findStationsWithSensors,
} from '../services/stationQuery.service.js';
import { REFERENCES, EXACT_MATCH, findOrCreateReference } from '../services/stationReference.service.js';
import { PROTECTED_FIELDS, findInvalidFields } from '../services/stationUpdate.service.js';

/** Builds a handler that answers with the rows of `load`. */
const listStations = (label, load) => async (req, res) => {
  try {
    logger.info(`-> [GET] /${label}: Initiated`);
    const rows = await load();
    logger.info(`<- [GET] /${label}: Success. Fetched ${rows.length} records.`);
    res.json(rows);
  } catch (error) {
    logger.error(`<- [GET] /${label}: DB Error occurred`, { error: error.message, stack: error.stack });
    res.status(500).json({ error: 'Gagal ambil data stasiun' });
  }
};

export const getAllStasiun = listStations('getAllStasiun', () => findStations());
export const getAllActiveStasiun = listStations('getAllActiveStasiun', findActiveStations);
export const getAllStasiunWithSensor = listStations('getAllStasiunWithSensor', findStationsWithSensors);

export const getAllStasiunCodes = async (req, res) => {
  try {
    const rows = await Stasiun.findAll({
      attributes: ['kode_stasiun'],
      order: [['kode_stasiun', 'ASC']],
      raw: true,
    });
    res.json({ success: true, data: rows, message: 'Data kode stasiun berhasil diambil' });
  } catch (error) {
    logger.error('<- [GET] /getAllStasiunCodes: DB Error occurred', { error: error.message });
    sendFailure(res, 500, 'Gagal ambil data kode stasiun', { error: error.message });
  }
};

/** Names accepted by the CSV import and the edit form. */
export const getForeignKeyOptions = async (req, res) => {
  const namesOf = async ({ model, nameColumn }) => {
    const rows = await model.findAll({ attributes: [nameColumn], order: [[nameColumn, 'ASC']], raw: true });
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
    if (!isScalar(code)) return sendFailure(res, 400, 'Station code must be a single value');

    const station = await findStationByCode(code);
    if (!station) {
      logger.warn(`<- [GET] /getStasiunByCode: Not Found - No stasiun found with code: ${code}`);
      return sendFailure(res, 404, 'Stasiun tidak ditemukan');
    }

    res.json({ success: true, data: station, message: 'Data stasiun berhasil diambil' });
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
      data[reference.idColumn] = await findOrCreateReference(reference, name, EXACT_MATCH);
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

    // findInvalidFields allows only EDITABLE_COLUMNS, so no other column can be written.
    const [matched] = await Stasiun.update(
      {
        ...Object.fromEntries(columns.map((column) => [column, data[column]])),
        updated_at: literal('CURRENT_TIMESTAMP'),
      },
      { where: { kode_stasiun: code } }
    );
    if (matched === 0) {
      logger.warn(`<- [PUT/PATCH] /updateStasiunByCode: Not Found - Station code ${code} does not exist`);
      return sendFailure(res, 404, 'Stasiun tidak ditemukan');
    }

    const updated = await findStationByCode(code, { withIds: false });
    logger.info(`<- [PUT/PATCH] /updateStasiunByCode: Success - Data updated for code: ${code}`);
    res.json({ success: true, data: updated, message: 'Data stasiun berhasil diperbarui' });
  } catch (error) {
    logger.error(`<- [PUT/PATCH] /updateStasiunByCode: Error updating code ${req.params.code}`, { error: error.message, stack: error.stack });
    sendFailure(res, 500, 'Gagal memperbarui data stasiun', { error: error.message });
  }
};

/** The five most recently updated stations, for the dashboard. */
export const getRecentUpdates = async (req, res) => {
  try {
    const rows = await Stasiun.findAll({
      attributes: ['kode_stasiun'],
      order: [['updated_at', 'DESC']],
      limit: 5,
      raw: true,
    });
    res.json({ success: true, data: rows, message: 'Data update terkini berhasil diambil' });
  } catch (error) {
    logger.error('<- [GET] /getRecentUpdates: DB Error occurred', { error: error.message });
    sendFailure(res, 500, 'Gagal ambil data update terkini', { error: error.message });
  }
};
