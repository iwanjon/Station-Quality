// Calls to the upstream QC API and the SLMON feed, cached in Redis where it is available.
import axios from 'axios';
import dayjs from 'dayjs';
import getRedisClient from '../config/redisClient.js';
import { API_BASE_URL, API_KEY, SLMON_URL } from '../config/env.js';
import { cached, readCache } from '../utils/cacheHelper.js';

const HOUR = 3600;
const DAY = 86400;
const DEFAULT_CACHE_TTL = HOUR;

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
  return (await readQCSummary(date, customTtl)).data;
}

/** `fetchQCSummary` that answers `{ data, cached }`, where `cached` is true on a cache hit. */
export async function readQCSummary(date, customTtl) {
  const cacheKey = `qc:summary:${date}`;
  const client = getRedisClient();

  const hit = await readCache(client, cacheKey);
  if (hit) {
    if (!customTtl) return { data: hit.value, cached: true };
    try {
      if ((await client.ttl(cacheKey)) > customTtl) return { data: hit.value, cached: true };
      console.log(`♻️ Refreshing ${cacheKey} (${dayjs().format('YYYY-MM-DD')})`);
    } catch (err) {
      console.warn(`⚠️ Redis error: ${err.message}`);
    }
  }

  return { data: await refreshQCSummary(date, customTtl), cached: false };
}

/** The QC summary of `date` straight from the upstream API, stored in the cache. */
export async function refreshQCSummary(date, customTtl) {
  const client = getRedisClient();
  return fetchBody(`QC summary ${date}`, async () => {
    const response = await apiGetJson(`/qc/data/summary/${toPath(date)}`);
    if (client) {
      const ttl = customTtl ? parseInt(customTtl) : DEFAULT_CACHE_TTL;
      await client.setEx(`qc:summary:${date}`, ttl, JSON.stringify(response.data));
    }
    return response;
  });
}

// --- SLMON last status ---
//
// The feed is large (about 750 KB) and slow (6 to 10 seconds), and it sometimes fails. So the last
// good copy is kept in this process (no Redis needed) and:
//  - a copy younger than SLMON_FRESH_MS is served as it is, without asking SLMON again;
//  - visitors who arrive while a request is running share it instead of starting their own;
//  - when SLMON fails, the last good copy is served with `stale: true` instead of an error. The
//    dashboard shows how old it is. Only when there has never been a good copy is it an error.
// The answer is the feed plus `stale` and `age_seconds` (how old the copy is).
const SLMON_FRESH_MS = 30_000;
const SLMON_TIMEOUT_MS = 20_000;

let slmonCopy = null; // { body, fetchedAt } of the last good answer
let slmonRequest = null; // the request in progress, if any
let slmonClock = () => Date.now();

/** For tests: forget the copy, and optionally replace the clock. */
export const resetSlmonCache = (clock = () => Date.now()) => {
  slmonCopy = null;
  slmonRequest = null;
  slmonClock = clock;
};

const slmonAnswer = (stale) => ({
  ...slmonCopy.body,
  stale,
  age_seconds: Math.round((slmonClock() - slmonCopy.fetchedAt) / 1000),
});

const refreshSlmon = () => {
  slmonRequest ??= fetchBody('SLMON last status', () =>
    axios.get(SLMON_URL, { headers: { Accept: 'application/json' }, timeout: SLMON_TIMEOUT_MS }))
    .then((body) => {
      if (!Array.isArray(body?.features)) throw new Error('SLMON answered without a list of features');
      slmonCopy = { body, fetchedAt: slmonClock() };
    })
    .finally(() => {
      slmonRequest = null;
    });
  return slmonRequest;
};

export async function fetchSLMONLastStatus() {
  if (slmonCopy && slmonClock() - slmonCopy.fetchedAt < SLMON_FRESH_MS) return slmonAnswer(false);
  try {
    await refreshSlmon();
    return slmonAnswer(false);
  } catch (err) {
    if (slmonCopy) return slmonAnswer(true);
    throw err;
  }
}

const fetchImage = (kind, date, code, channel) =>
  apiGet(`/qc/data/${kind}/${toPath(date, code, channel)}`, { responseType: 'stream' });

export const fetchPsdImage = (date, code, channel) => fetchImage('psd', date, code, channel);
export const fetchSignalImage = (date, code, channel) => fetchImage('signal', date, code, channel);
