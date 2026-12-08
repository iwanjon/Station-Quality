// Calls to the upstream QC API and the SLMON feed, cached in Redis where it is available.
import axios from 'axios';
import dayjs from 'dayjs';
import getRedisClient from '../config/redisClient.js';
import { API_BASE_URL, API_KEY, SLMON_URL } from '../config/env.js';
import { cached, readCache } from '../utils/cacheHelper.js';

const HOUR = 3600;
const DAY = 86400;
const DEFAULT_CACHE_TTL = HOUR;
const SLMON_CACHE_TTL = 60;

/** Joins values into URL path segments, so that none of them can add path or query parts. */
export const toPath = (...segments) => segments.map(encodeURIComponent).join('/');

/** Authenticated GET against the upstream API. */
export const apiGet = (path, { headers, ...options } = {}) =>
  axios.get(`${API_BASE_URL}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${API_KEY}`, ...headers },
  });

/** `apiGet` that asks for JSON. */
export const apiGetJson = (path, options) =>
  apiGet(path, { ...options, headers: { Accept: 'application/json' } });

const logApiError = (label, err) => {
  if (err.response) {
    console.error(`❌ ${label} API error:`, err.response.status, err.response.data);
  } else {
    console.error(`❌ ${label} request failed:`, err.message);
  }
};

/** Runs `request`, returns its body and logs failures before rethrowing them. */
const fetchBody = async (label, request) => {
  try {
    console.log(`🔎 Fetching ${label}`);
    const response = await request();
    return response.data;
  } catch (err) {
    logApiError(label, err);
    throw err;
  }
};

const cachedApiGet = (cacheKey, ttl, label, path) =>
  cached(cacheKey, ttl, () => fetchBody(label, () => apiGetJson(path)));

export const fetchQCSiteDetail = (code) =>
  cachedApiGet(`qc:sitedetail:${code}`, DAY, `QC site detail ${code}`, `/qc/site/detail/${toPath(code)}`);

export const fetchQCDetail = (stationId, date) =>
  cachedApiGet(`qc:detail:${stationId}:${date}`, DEFAULT_CACHE_TTL,
    `QC detail ${stationId} ${date}`, `/qc/data/detail/${toPath(stationId, date)}`);

export const fetchLatencyDetail = (stationCode, channel) =>
  cachedApiGet(`latency:detail:${stationCode}:${channel}`, DEFAULT_CACHE_TTL,
    `latency ${stationCode} ${channel}`, `/metadata/latency/${toPath(stationCode, channel)}`);

/**
 * QC summary for one date.
 * With `customTtl`, a cached copy is reused only while its remaining lifetime exceeds `customTtl`;
 * otherwise it is refetched and stored for `customTtl` seconds.
 * Unlike the other fetchers, a failed cache write is an error here.
 */
export async function fetchQCSummary(date, customTtl) {
  const cacheKey = `qc:summary:${date}`;
  const client = getRedisClient();

  const hit = await readCache(client, cacheKey);
  if (hit) {
    if (!customTtl) return hit.value;
    try {
      if ((await client.ttl(cacheKey)) > customTtl) return hit.value;
      console.log(`♻️ Refreshing ${cacheKey} (${dayjs().format('YYYY-MM-DD')})`);
    } catch (err) {
      console.warn(`⚠️ Redis error: ${err.message}`);
    }
  }

  return fetchBody(`QC summary ${date}`, async () => {
    const response = await apiGetJson(`/qc/data/summary/${toPath(date)}`);
    if (client) {
      const ttl = customTtl ? parseInt(customTtl) : DEFAULT_CACHE_TTL;
      await client.setEx(cacheKey, ttl, JSON.stringify(response.data));
    }
    return response;
  });
}

export const fetchSLMONLastStatus = () =>
  cached('slmon:laststatus', SLMON_CACHE_TTL, () =>
    fetchBody('SLMON last status', () =>
      axios.get(SLMON_URL, { headers: { Accept: 'application/json' }, timeout: 10000 })));

const fetchImage = (kind, date, code, channel) =>
  apiGet(`/qc/data/${kind}/${toPath(date, code, channel)}`, { responseType: 'stream' });

export const fetchPsdImage = (date, code, channel) => fetchImage('psd', date, code, channel);
export const fetchSignalImage = (date, code, channel) => fetchImage('signal', date, code, channel);
