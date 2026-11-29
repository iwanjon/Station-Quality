// Instrument history. Refreshing it is delegated to history_app.
import axios from 'axios';
import { col, fn } from 'sequelize';
import { Stasiun, StasiunHistory } from '../models/index.js';
import logger from '../utils/logger.js';
import { sendFailure } from '../utils/response.js';
import { isScalar } from '../utils/validators.js';
import { ensureTrailingSlash, ensureCleanStartingSlash } from '../utils/pathHelper.js';

const HISTORY_COLUMNS = [
  'history_id', 'stasiun_id', [col('station.kode_stasiun'), 'kode_stasiun'], [col('station.net'), 'net'],
  'channel', 'sensor_name', 'digitizer_name', 'total_gain', 'input_unit', 'sampling_rate',
  'start_date', 'end_date', 'paz', 'status', 'created_at', 'response_path',
];

/**
 * History rows with their station code, active ones first.
 * @param {object} [options]
 * @param {object} [options.where]    condition on the history row
 * @param {object} [options.station]  condition on its station
 */
const findHistory = ({ where, station } = {}) =>
  StasiunHistory.findAll({
    attributes: HISTORY_COLUMNS,
    where,
    include: [{ model: Stasiun, as: 'station', attributes: [], where: station, required: true }],
    order: [
      ['status', 'DESC'],
      [fn('TRIM', col('stasiun_history.input_unit')), 'ASC'],
      ['channel', 'ASC'],
    ],
    raw: true,
  });

const handleError = (res, error, message) => {
  logger.error(message, { error: error.message, stack: error.stack });
  return sendFailure(res, 500, message, { error: error.message });
};

export const getStationHistoryByCode = async (req, res) => {
  try {
    const { code } = req.query;
    if (!code) return sendFailure(res, 400, 'Station code is required');
    if (!isScalar(code)) return sendFailure(res, 400, 'Station code must be a single value');

    const rows = await findHistory({ station: { kode_stasiun: code } });
    res.json({ success: true, data: rows, message: 'Station history data retrieved successfully' });
  } catch (error) {
    handleError(res, error, 'Failed to retrieve station history data');
  }
};

export const getAllStationHistory = async (req, res) => {
  try {
    logger.info('Fetching all station history data');
    const rows = await findHistory();
    res.json({ success: true, data: rows, message: 'All station history data retrieved successfully' });
  } catch (error) {
    handleError(res, error, 'Failed to retrieve station history data');
  }
};

/** `:id` is a stasiun_id. */
export const getStationHistoryById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return sendFailure(res, 400, 'Station ID is required');

    const rows = await findHistory({ where: { stasiun_id: id } });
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

    const rows = await Stasiun.findAll({
      attributes: ['stasiun_id', 'kode_stasiun'],
      where: { stasiun_id: id },
      raw: true,
    });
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

    const rows = await StasiunHistory.findAll({
      attributes: ['history_id', 'response_path'],
      where: { history_id: id },
      raw: true,
    });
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
