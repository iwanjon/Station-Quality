// Instrument history. Refreshing it is delegated to history_app.
import axios from 'axios';
import { col, fn } from 'sequelize';
import { Stasiun, StasiunHistory } from '../models/index.js';
import logger from '../utils/logger.js';
import { HISTORY_APP_TIMEOUT_MS } from '../config/env.js';
import { sendFailure } from '../utils/response.js';
import { isScalar } from '../utils/validators.js';
import { inUseValue } from '../services/stationQuery.service.js';
import { ensureTrailingSlash, ensureCleanStartingSlash } from '../utils/pathHelper.js';

// history_app saves the metadata's start and end dates in UTC, while the connection reads DATETIME
// as local time. Formatting them in the query keeps them UTC: "2020-01-01T00:00:00Z".
const utc = (column) => [fn('DATE_FORMAT', col(`stasiun_history.${column}`), '%Y-%m-%dT%H:%i:%sZ'), column];

const HISTORY_COLUMNS = [
  'history_id', 'stasiun_id', [col('station.kode_stasiun'), 'kode_stasiun'], [col('station.net'), 'net'],
  'channel', 'location_code', 'sensor_name', 'digitizer_name', 'total_gain', 'input_unit', 'sampling_rate',
  utc('start_date'), utc('end_date'), 'paz', [inUseValue(), 'status'], 'created_at', 'response_path',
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
      [inUseValue(), 'DESC'],
      [fn('TRIM', col('stasiun_history.input_unit')), 'ASC'],
      ['channel', 'ASC'],
    ],
    raw: true,
  });

const handleError = (res, error, message) => {
  logger.error(message, { error: error.message, stack: error.stack });
  return sendFailure(res, 500, message, { error: error.message });
};

/** A failed call to history_app: 504 when it took too long, otherwise 502 with its reason. */
const historyAppFailure = (res, error) => {
  logger.error('history_app request failed', { error: error.message, status: error.response?.status });
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return sendFailure(res, 504, `history_app did not answer within ${HISTORY_APP_TIMEOUT_MS / 1000} s`);
  }
  if (error.response) {
    const detail = error.response.data?.detail;
    const reason = typeof detail === 'string' ? detail : `it answered with status ${error.response.status}`;
    return sendFailure(res, 502, `history_app: ${reason}`);
  }
  return sendFailure(res, 502, 'history_app is not reachable');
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
    let response;
    try {
      response = await axios.put(serviceUrl + encodeURIComponent(rows[0].kode_stasiun), null, {
        timeout: HISTORY_APP_TIMEOUT_MS,
      });
    } catch (error) {
      return historyAppFailure(res, error);
    }
    if (response.status !== 204) {
      return sendFailure(res, 502, `history_app: unexpected status ${response.status}`);
    }

    res.json({ success: true, data: rows, message: 'Station history data has been updated' });
  } catch (error) {
    handleError(res, error, 'Failed to update station history data');
  }
};

// Metadata downloads: history_app sends the SC3ML file from INV_URL as it is, or converts it to StationXML.
const METADATA_FORMATS = { sc3ml: 'sc3ml.xml', stationxml: 'station.xml' };

/** history_app's `detail` from an error body that arrived as bytes. */
const withJsonBody = (error) => {
  const data = error.response?.data;
  if (Buffer.isBuffer(data) || data instanceof ArrayBuffer) {
    try {
      error.response.data = JSON.parse(Buffer.from(data).toString('utf8'));
    } catch {
      error.response.data = undefined;
    }
  }
  return error;
};

/** GET /metadata/:code/:format — the station's metadata file as a download. */
export const downloadStationMetadata = async (req, res) => {
  try {
    const { code, format } = req.params;
    const suffix = Object.hasOwn(METADATA_FORMATS, format) ? METADATA_FORMATS[format] : null;
    if (!suffix) return sendFailure(res, 400, 'Format must be sc3ml or stationxml');

    const station = await Stasiun.findOne({ attributes: ['kode_stasiun', 'net'], where: { kode_stasiun: code }, raw: true });
    if (!station) return sendFailure(res, 404, 'Station not found');

    const url = ensureTrailingSlash(process.env.HISTORY_APP) + 'stasiun_metadata/'
      + [station.kode_stasiun.trim(), format].map(encodeURIComponent).join('/');
    let response;
    try {
      response = await axios.get(url, { timeout: HISTORY_APP_TIMEOUT_MS, responseType: 'arraybuffer' });
    } catch (error) {
      if (error.response?.status === 400) {
        return sendFailure(res, 404, 'The metadata server has no file for this station');
      }
      return historyAppFailure(res, withJsonBody(error));
    }

    const name = [station.net || 'IA', station.kode_stasiun]
      .map((part) => String(part).replace(/[^A-Za-z0-9]/g, '')).join('.');
    // inline: the browser shows the XML; "Save page" keeps this name. `name` holds letters, digits and dots only.
    res.set('Content-Disposition', `inline; filename="${name}.${suffix}"`);
    res.type('application/xml');
    res.send(Buffer.from(response.data));
  } catch (error) {
    handleError(res, error, 'Failed to download the station metadata');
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
