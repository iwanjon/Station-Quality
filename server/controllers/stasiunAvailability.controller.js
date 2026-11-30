// Availability from the upstream API, limited to stations known in the database.
import { Op } from 'sequelize';
import { Stasiun } from '../models/index.js';
import getRedisClient from '../config/redisClient.js';
import { apiGetJson, toPath } from '../services/externalApi.js';
import {
  resolveDateRange,
  lastSevenDays,
  monthToDate,
  averageAvailability,
} from '../services/availability.service.js';
import { readCache, writeCache } from '../utils/cacheHelper.js';
import { sendFailure } from '../utils/response.js';
import logger from '../utils/logger.js';

const CACHE_TTL = 30 * 60;
// Like SQL `!=`, this leaves out stations without a status.
const NOT_DISMANTLED = { [Op.ne]: 'dismantled' };

/** Answers from the cache when possible. Returns true if a response was sent. */
const sendCached = async (res, cacheKey) => {
  const hit = await readCache(getRedisClient(), cacheKey);
  if (!hit) return false;
  res.json({ success: true, message: 'Data retrieved from cache', cached: true, cache_key: cacheKey, ...hit.value });
  return true;
};

/** Caches `body` and sends it as a freshly built response. */
const sendFresh = async (res, cacheKey, message, body) => {
  await writeCache(getRedisClient(), cacheKey, CACHE_TTL, body);
  res.json({ success: true, message, cached: false, cache_key: cacheKey, ...body });
};

/** All non-dismantled stations, by default for the last week. */
export const getAllStationAvailability = async (req, res) => {
  try {
    const range = resolveDateRange(req.query, lastSevenDays);
    if (range.error) return sendFailure(res, 400, range.error);

    const cacheKey = `availability:${range.start_date}:${range.end_date}`;
    if (await sendCached(res, cacheKey)) return;

    const { data: upstream } = await apiGetJson('/qc/data/availability/', { params: range, timeout: 90000 });
    const upstreamData = upstream.data;
    const upstreamCodes = Object.keys(upstreamData);

    const stationRows = await Stasiun.findAll({
      attributes: ['kode_stasiun'],
      where: { status: NOT_DISMANTLED },
      raw: true,
    });
    if (stationRows.length === 0) {
      return sendFailure(res, 404, 'Tidak ada stasiun ditemukan di database');
    }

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
      originalStationCount: upstream.meta.stationCount,
      originalTotalRecords: upstream.meta.totalRecords,
      matchedStations: matched.length,
      missingInApiStations: missing.length,
      removedStations: upstreamCodes.length - matched.length,
      dateRange: range,
    };
    const message = `Successfully integrated availability data. Total: ${stationCount} stations `
      + `(${matched.length} with data, ${missing.length} with null availability).`;

    await sendFresh(res, cacheKey, message, { meta, data });
  } catch (error) {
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

    const cacheKey = `availability:${stationCode}:${range.start_date}:${range.end_date}`;
    if (await sendCached(res, cacheKey)) return;

    const station = await Stasiun.findOne({
      attributes: ['kode_stasiun'],
      where: { kode_stasiun: stationCode, status: NOT_DISMANTLED },
      raw: true,
    });
    if (!station) {
      return sendFailure(res, 404, `Station ${stationCode} not found in database`);
    }

    const { data: upstream } = await apiGetJson(`/qc/data/availability/${toPath(stationCode)}`, { params: range, timeout: 30000 });
    const records = upstream.data?.length > 0
      ? upstream.data.map((record) => averageAvailability(record))
      : [{ timestamp: range.start_date, availability: null }];

    await sendFresh(res, cacheKey, `Successfully retrieved availability data for station ${stationCode}`, {
      meta: { stationCode, totalRecords: records.length, dateRange: range },
      data: { [stationCode]: records },
    });
  } catch (error) {
    logger.error('Station availability request failed', { error: error.message });
    if (error.response?.status === 404) {
      return sendFailure(res, 404, 'Station data not found in external API', { error: error.message });
    }
    sendFailure(res, 500, 'Terjadi kesalahan dalam mengambil data stasiun', { error: error.message });
  }
};
