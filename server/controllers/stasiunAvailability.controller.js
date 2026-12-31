// Availability from the upstream API, limited to stations known in the database.
import { Op } from 'sequelize';
import { Stasiun } from '../models/index.js';
import getRedisClient from '../config/redisClient.js';
import { loadAvailability } from '../services/availabilitySources.js';
import {
  resolveDateRange,
  lastSevenDays,
  monthToDate,
  averageAvailability,
} from '../services/availability.service.js';
import { readCache, writeCache } from '../utils/cacheHelper.js';
import { sendFailure } from '../utils/response.js';
import { withBackup, setSourceHeaders } from '../services/upstreamBackup.js';
import logger from '../utils/logger.js';

const CACHE_TTL = 30 * 60;
// Like SQL `!=`, this leaves out stations without a status.
const NOT_DISMANTLED = { [Op.ne]: 'dismantled' };

/** The cached body under `cacheKey`, or one built by `build` and cached. Answers `{ data, cached }`. */
const cachedBody = async (cacheKey, build) => {
  const client = getRedisClient();
  const hit = await readCache(client, cacheKey);
  if (hit) return { data: hit.value, cached: true };
  const body = await build();
  await writeCache(client, cacheKey, CACHE_TTL, body);
  return { data: body, cached: false };
};

const MESSAGES = {
  cache: 'Data retrieved from cache',
  backup: 'Backup data: the upstream API is off or has no data for this request',
};

/** Sends `{ data, info }` from withBackup: `cached` and `data_source` say which copy it is. */
const sendAnswer = (res, cacheKey, { data: body, info }) => {
  setSourceHeaders(res, info);
  const { message, ...rest } = body;
  res.json({
    success: true,
    message: MESSAGES[info.source] ?? message,
    cached: info.source === 'cache',
    cache_key: cacheKey,
    data_source: info,
    ...rest,
  });
};

/** Thrown when the database has no stations, which no backup can fix. */
class NoStationsError extends Error {}

/** Builds the all-station body for `range` from the upstream API and the station table. */
const buildAllStationBody = async (range) => {
  const upstreamData = await loadAvailability(range);
  const upstreamCodes = Object.keys(upstreamData);

  const stationRows = await Stasiun.findAll({
    attributes: ['kode_stasiun'],
    where: { status: NOT_DISMANTLED },
    raw: true,
  });
  if (stationRows.length === 0) throw new NoStationsError();

  const knownCodes = new Set(stationRows.map((row) => row.kode_stasiun));
  const matched = upstreamCodes.filter((code) => knownCodes.has(code));
  const upstreamSet = new Set(upstreamCodes);
  const missing = [...knownCodes].filter((code) => !upstreamSet.has(code));

  // Stations without upstream data get one record with a null value.
  const data = {};
  for (const code of matched) {
    data[code] = upstreamData[code].map((record) => averageAvailability(record, { includeChannels: true }));
  }
  for (const code of missing) {
    data[code] = [{ timestamp: range.start_date, availability: null }];
  }

  const stationCount = matched.length + missing.length;
  const meta = {
    stationCount,
    totalRecords: Object.values(data).reduce((sum, records) => sum + records.length, 0),
    originalStationCount: upstreamCodes.length,
    originalTotalRecords: Object.values(upstreamData).reduce((sum, records) => sum + records.length, 0),
    matchedStations: matched.length,
    missingInApiStations: missing.length,
    removedStations: upstreamCodes.length - matched.length,
    dateRange: range,
  };
  const message = `Successfully integrated availability data. Total: ${stationCount} stations `
    + `(${matched.length} with data, ${missing.length} with null availability).`;
  return { message, meta, data };
};

const allStationKey = (range) => `availability:v2:${range.start_date}:${range.end_date}`;
const loadAllStations = (range) => cachedBody(allStationKey(range), () => buildAllStationBody(range));

/** All non-dismantled stations, by default for the last week. */
export const getAllStationAvailability = async (req, res) => {
  try {
    const range = resolveDateRange(req.query, lastSevenDays);
    if (range.error) return sendFailure(res, 400, range.error);

    // One day (the Dashboard asks for yesterday) can fall back to the latest day kept; a longer
    // range only to a backup of exactly that range.
    const oneDay = range.start_date === range.end_date;
    const answer = await withBackup({
      kind: oneDay ? 'availability-day' : 'availability-range',
      id: oneDay ? range.start_date : `${range.start_date}:${range.end_date}`,
      date: oneDay ? range.start_date : undefined,
      load: () => loadAllStations(range),
      loadDate: (day) => loadAllStations({ start_date: day, end_date: day }),
      hasData: (body) => body?.meta?.matchedStations > 0,
    });
    sendAnswer(res, allStationKey(range), answer);
  } catch (error) {
    if (error instanceof NoStationsError) {
      return sendFailure(res, 404, 'Tidak ada stasiun ditemukan di database');
    }
    logger.error('Availability integration failed', { error: error.message });
    sendFailure(res, 500, 'Terjadi kesalahan dalam integrasi data', { error: error.message });
  }
};

/** One station, by default from the start of the current month. */
export const getStationAvailabilityByCode = async (req, res) => {
  try {
    const { stationCode } = req.params;
    if (!stationCode) return sendFailure(res, 400, 'Station code is required');

    const range = resolveDateRange(req.query, monthToDate);
    if (range.error) return sendFailure(res, 400, range.error);

    const station = await Stasiun.findOne({
      attributes: ['kode_stasiun'],
      where: { kode_stasiun: stationCode, status: NOT_DISMANTLED },
      raw: true,
    });
    if (!station) {
      return sendFailure(res, 404, `Station ${stationCode} not found in database`);
    }

    const cacheKey = `availability:v2:${stationCode}:${range.start_date}:${range.end_date}`;
    const answer = await withBackup({
      kind: 'availability-station',
      id: `${stationCode}:${range.start_date}:${range.end_date}`,
      load: () => cachedBody(cacheKey, async () => {
        const data = await loadAvailability(range, stationCode);
        const records = data[stationCode]?.length > 0
          ? data[stationCode].map((record) => averageAvailability(record))
          : [{ timestamp: range.start_date, availability: null }];
        return {
          message: `Successfully retrieved availability data for station ${stationCode}`,
          meta: { stationCode, totalRecords: records.length, dateRange: range },
          data: { [stationCode]: records },
        };
      }),
    });
    sendAnswer(res, cacheKey, answer);
  } catch (error) {
    logger.error('Station availability request failed', { error: error.message });
    if (error.response?.status === 404) {
      return sendFailure(res, 404, 'Station data not found in external API', { error: error.message });
    }
    sendFailure(res, 500, 'Terjadi kesalahan dalam mengambil data stasiun', { error: error.message });
  }
};
