// Instrument history. Refreshing it is delegated to history_app.
import axios from 'axios';
import pool from '../config/database.js';
import logger from '../utils/logger.js';
import { sendFailure } from '../utils/response.js';
import { ensureTrailingSlash, ensureCleanStartingSlash } from '../utils/pathHelper.js';

const selectHistory = (where = '') => `
  SELECT
    h.history_id, h.stasiun_id, s.kode_stasiun, s.net, h.channel, h.sensor_name, h.digitizer_name,
    h.total_gain, h.input_unit, h.sampling_rate, h.start_date, h.end_date, h.paz, h.status,
    h.created_at, h.response_path
  FROM stasiun_history h
  INNER JOIN stasiun s ON h.stasiun_id = s.stasiun_id
  ${where}
  ORDER BY h.status DESC, TRIM(h.input_unit) ASC, h.channel ASC`;

// KNOWN BUG: several of these columns do not exist, so GET /station/:id always answers 500.
// Left as it was because this refactor must not change behaviour.
const SELECT_HISTORY_BY_STATION_ID = `
  SELECT
    h.history_id, h.stasiun_id, s.kode_stasiun, s.net, h.SHE, h.SHN, h.SHZ, h.data_logger,
    h.total_gain, h.input_unit, h.sampling_rate, h.sensor_type, h.start_date, h.end_date, h.PAZ,
    h.status, h.created_at, h.response_path
  FROM stasiun_history h
  INNER JOIN stasiun s ON h.stasiun_id = s.stasiun_id
  WHERE h.stasiun_id = ?
  ORDER BY h.created_at DESC`;

const handleError = (res, error, message) => {
  logger.error(message, { error: error.message, stack: error.stack });
  return sendFailure(res, 500, message, { error: error.message });
};

export const getStationHistoryByCode = async (req, res) => {
  try {
    const { code } = req.query;
    if (!code) return sendFailure(res, 400, 'Station code is required');

    const [rows] = await pool.query(selectHistory('WHERE s.kode_stasiun = ?'), [code]);
    res.json({ success: true, data: rows, message: 'Station history data retrieved successfully' });
  } catch (error) {
    handleError(res, error, 'Failed to retrieve station history data');
  }
};

export const getAllStationHistory = async (req, res) => {
  try {
    logger.info('Fetching all station history data');
    const [rows] = await pool.query(selectHistory());
    res.json({ success: true, data: rows, message: 'All station history data retrieved successfully' });
  } catch (error) {
    handleError(res, error, 'Failed to retrieve station history data');
  }
};

export const getStationHistoryById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return sendFailure(res, 400, 'Station ID is required');

    const [rows] = await pool.query(SELECT_HISTORY_BY_STATION_ID, [id]);
    res.json({ success: true, data: rows, message: 'Station history data retrieved successfully' });
  } catch (error) {
    handleError(res, error, 'Failed to retrieve station history data');
  }
};

/** Asks history_app to refresh one station. `:id` is a stasiun_id. */
export const updateStationHistoryById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return sendFailure(res, 400, 'Station ID is required');

    const [rows] = await pool.query(
      `SELECT h.stasiun_id, h.kode_stasiun FROM stasiun h
       WHERE h.stasiun_id = ? ORDER BY h.stasiun_id DESC`,
      [id]
    );
    if (rows.length === 0) throw new Error('data doesnt exist');

    const serviceUrl = ensureTrailingSlash(process.env.HISTORY_APP)
      + ensureTrailingSlash(process.env.HISTORY_APP_STATION_HISTORY_PATH);
    const response = await axios.put(serviceUrl + encodeURIComponent(rows[0].kode_stasiun));
    if (response.status !== 204) throw new Error('invalid response');

    res.json({ success: true, data: rows, message: 'Station history data has been updated' });
  } catch (error) {
    handleError(res, error, 'Failed to update station history data');
  }
};

/** Returns the public URL of the response plot belonging to a history row. */
export const getResponseImageHistoryById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return sendFailure(res, 400, 'Station ID is required');

    const [rows] = await pool.query(
      'SELECT h.history_id, h.response_path FROM stasiun_history h WHERE h.history_id = ?',
      [id]
    );
    if (rows.length === 0) throw new Error('data doesnt exist');

    const responsePath = rows[0].response_path;
    if (responsePath == null || responsePath.trim() === '') {
      return res.json({ success: false, data: null, message: 'response not found' });
    }

    const url = ensureTrailingSlash(process.env.HISTORY_APP_FORWARD) + ensureCleanStartingSlash(responsePath);
    res.json({ success: true, data: url, message: 'response found' });
  } catch (error) {
    handleError(res, error, 'response not found');
  }
};
