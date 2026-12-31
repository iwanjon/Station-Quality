// Backup warm-up: fetches, once or twice a day (UPSTREAM_BACKUP.warmupAt, run by scripts/scheduler.js),
// what the pages ask for at night, and keeps it as backup (services/upstreamBackup.js). Without it a
// copy exists only for what somebody happened to open while the upstream API was on.
//
// The kinds and ids must be the ones the controllers use, or the night will not find the copies:
//  - qc-summary/<date>, availability-day/<date>: yesterday and today. Pages ask for "yesterday",
//    which after midnight is today's date at warm-up time (usually not processed yet: then the
//    newest earlier day is served at night, as without the warm-up).
//  - availability-range/<start>:<end>: the Station Availability default (first day of last month
//    to the last day of this month), for today and for tomorrow when tomorrow starts a new month.
//  - qc-site/<code>: every station's site detail (the Station Quality page asks for all of them).
// QC detail is not fetched: it is one request per station and day, and kept when someone opens it.
import { Stasiun } from '../models/index.js';
import getRedisClient from '../config/redisClient.js';
import { UPSTREAM_BACKUP } from '../config/env.js';
import { writeCache } from '../utils/cacheHelper.js';
import { apiGetJson, refreshQCSummary, toPath } from './externalApi.js';
import {
  AVAILABILITY_CACHE_TTL,
  allStationKey,
  buildAllStationBody,
} from './allStationAvailability.service.js';
import { backupEnabled, localDate, saveBackup } from './upstreamBackup.js';

const STOP_AFTER_FAILURES = 10; // site detail: consecutive failures (not 404) before giving up

const nonEmpty = (data) => Array.isArray(data) && data.length > 0;
const isNotFound = (err) => err?.response?.status === 404;

/** First day of the previous month to the last day of the month of `date` (YYYY-MM-DD). */
export const defaultAvailabilityRange = (date) => {
  const [year, month] = date.split('-').map(Number); // month 1-12
  const start = new Date(Date.UTC(year, month - 2, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return { start_date: start.toISOString().slice(0, 10), end_date: end.toISOString().slice(0, 10) };
};

/** Runs `task` over `items`, `limit` at a time. */
async function eachLimited(items, limit, task) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/**
 * Fetches and keeps one backup. `fetch` answers the body; `hasData` says whether it is worth keeping.
 * Never throws: the outcome is counted in `report`.
 */
async function keep(report, label, fetch, hasData, store) {
  try {
    const body = await fetch();
    if (!hasData(body)) {
      report.noData.push(label);
      return;
    }
    await store(body);
    report.saved.push(label);
  } catch (err) {
    if (isNotFound(err)) report.noData.push(label);
    else report.failed.push(`${label}: ${err.message}`);
  }
}

/** One warm-up run. Answers `{ saved, noData, failed }` (labels), or null when backups are off. */
export async function warmUpBackups({ concurrency = UPSTREAM_BACKUP.warmupConcurrency } = {}) {
  if (!backupEnabled()) return null;
  const report = { saved: [], noData: [], failed: [] };
  const client = getRedisClient();

  for (const date of [localDate(-1), localDate(0)]) {
    await keep(report, `qc-summary ${date}`, () => refreshQCSummary(date), nonEmpty,
      (body) => saveBackup('qc-summary', date, body, date));
    // Down (not merely without data): every further request would wait for its timeout too.
    if (date === localDate(-1) && report.failed.length > 0) {
      report.failed.push('stopped: the QC API is not answering; the copies kept earlier stay in place');
      return report;
    }

    const day = { start_date: date, end_date: date };
    await keep(report, `availability-day ${date}`, () => buildAllStationBody(day),
      (body) => body?.meta?.matchedStations > 0,
      async (body) => {
        await writeCache(client, allStationKey(day), AVAILABILITY_CACHE_TTL, body);
        await saveBackup('availability-day', date, body, date);
      });
  }

  const ranges = [defaultAvailabilityRange(localDate(0)), defaultAvailabilityRange(localDate(1))]
    .filter((range, index, all) => all.findIndex((r) => r.start_date === range.start_date) === index);
  for (const range of ranges) {
    const id = `${range.start_date}:${range.end_date}`;
    await keep(report, `availability-range ${id}`, () => buildAllStationBody(range),
      (body) => body?.meta?.matchedStations > 0,
      async (body) => {
        await writeCache(client, allStationKey(range), AVAILABILITY_CACHE_TTL, body);
        await saveBackup('availability-range', id, body);
      });
  }

  const stations = await Stasiun.findAll({ attributes: ['kode_stasiun'], raw: true });
  const codes = [...new Set(stations.map((s) => s.kode_stasiun?.trim()).filter(Boolean))];
  let failuresInARow = 0;
  await eachLimited(codes, concurrency, async (code) => {
    if (failuresInARow >= STOP_AFTER_FAILURES) return;
    const before = report.failed.length;
    await keep(report, `qc-site ${code}`,
      async () => (await apiGetJson(`/qc/site/detail/${toPath(code)}`)).data, nonEmpty,
      (body) => saveBackup('qc-site', code, body));
    failuresInARow = report.failed.length > before ? failuresInARow + 1 : 0;
  });
  if (failuresInARow >= STOP_AFTER_FAILURES) {
    report.failed.push(`qc-site: stopped after ${STOP_AFTER_FAILURES} failures in a row`);
  }
  return report;
}

/** `"22:30, 08:30"` -> cron expressions (`"30 22 * * *"`, ...); invalid or `off` entries are left out. */
export const warmupSchedules = (text) => (text || '')
  .split(',')
  .map((part) => /^(\d{1,2}):(\d{2})$/.exec(part.trim()))
  .filter((match) => match && Number(match[1]) <= 23 && Number(match[2]) <= 59)
  .map((match) => `${Number(match[2])} ${Number(match[1])} * * *`);
