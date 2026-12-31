// Backup copies of upstream answers, for when the upstream QC API is switched off or has no data.
// Settings and rules: UPSTREAM_BACKUP in config/env.js.
//
// A backup entry is `{ body, dataDate, savedAt }`, kept for `keepDays` in two places:
//  - Redis key `backup:<kind>:<id>` (fast), with a sorted set per kind that lists the dated
//    entries by date ("latest on or before a date");
//  - a file `<dir>/<kind>/<id>.json` (default server/storage/upstream-backup), which survives
//    restarts of Redis and of this server. Nothing is held in this process's memory.
// Older files are deleted when a newer copy of the same kind is saved (at most hourly per kind).
// What a caller gets back is `{ data, info }`; `info` says where the data came from:
//  { source: 'live' | 'cache' | 'backup', reason?, requestedDate?, dataDate?, savedAt?, window? }
// reason: 'window' (scheduled upstream downtime), 'upstream_down' (it failed), 'no_data' (it has
// nothing for that date or key).
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import getRedisClient from '../config/redisClient.js';
import { UPSTREAM_BACKUP } from '../config/env.js';

const DAY_MS = 86_400_000;
const NO_DATA_MS = 5 * 60_000; // how long "the upstream has nothing for this" is remembered
const PRUNE_EVERY_MS = 3_600_000;
const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let settings = { ...UPSTREAM_BACKUP };
let clock = () => Date.now();
const noData = new Map(); // `${kind}:${id}` -> time it may be asked again (a few short strings)
const lastPrune = new Map(); // kind -> time its folder was last cleaned
let downUntil = 0;

/** For tests: replace settings (for example `dir`) and clock, and forget the upstream state. */
export const configureBackup = (overrides = {}, newClock = () => Date.now()) => {
  settings = { ...UPSTREAM_BACKUP, ...overrides };
  clock = newClock;
  noData.clear();
  lastPrune.clear();
  downUntil = 0;
};

const rememberNoData = (key) => {
  const now = clock();
  for (const [k, until] of noData) if (until <= now) noData.delete(k);
  noData.set(key, now + NO_DATA_MS);
};

export const backupEnabled = () => settings.enabled;

// --- The scheduled window ---

/** `"23:00-08:00"` -> `{ start: 1380, end: 480 }` in minutes after midnight, or null. */
export const parseWindow = (text) => {
  const match = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(text || '');
  if (!match) return null;
  const [h1, m1, h2, m2] = match.slice(1).map(Number);
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) return null;
  const window = { start: h1 * 60 + m1, end: h2 * 60 + m2 };
  return window.start === window.end ? null : window;
};

if (UPSTREAM_BACKUP.enabled && UPSTREAM_BACKUP.window && !parseWindow(UPSTREAM_BACKUP.window)) {
  console.warn(`⚠️ UPSTREAM_BACKUP_WINDOW "${UPSTREAM_BACKUP.window}" is not HH:MM-HH:MM; no scheduled window is used.`);
}

/** Wall-clock parts of `ms` in the configured time zone. */
const localParts = (ms) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: settings.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const get = (type) => parts.find((p) => p.type === type).value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
};

/** True while the upstream API is scheduled to be off. */
export const inWindow = (ms = clock()) => {
  const window = settings.enabled && parseWindow(settings.window);
  if (!window) return false;
  const { minutes } = localParts(ms);
  return window.start < window.end
    ? minutes >= window.start && minutes < window.end
    : minutes >= window.start || minutes < window.end;
};

// --- Dates as YYYY-MM-DD text ---

const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const dateScore = (date) => Number(date.replaceAll('-', ''));

// --- The store ---

const redisKey = (kind, id) => `backup:${kind}:${id}`;
const indexKey = (kind) => `backup-index:${kind}`;

// --- Files ---
// Names come from kinds, dates and station codes. Anything but letters, digits, `-` and `_`
// (after `:` -> `__`) is not written, so a name can never leave the backup folder.

const SAFE_NAME = /^[A-Za-z0-9_-]+$/;
const backupDir = () => path.resolve(SERVER_ROOT, settings.dir);
const DATE_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

const filePath = (kind, id) => {
  const name = String(id).replaceAll(':', '__');
  return SAFE_NAME.test(kind) && SAFE_NAME.test(name) ? path.join(backupDir(), kind, `${name}.json`) : null;
};

const isExpired = (entry) => clock() - Date.parse(entry.savedAt) > settings.keepDays * DAY_MS;

/** Writes through a temporary file, so a reader never sees half a file. */
async function writeFile(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${clock()}.tmp`;
  try {
    await fs.writeFile(temporary, text);
    await fs.rename(temporary, file);
  } catch (err) {
    await fs.rm(temporary, { force: true });
    throw err;
  }
}

async function readFile(file) {
  if (!file) return null;
  try {
    const entry = JSON.parse(await fs.readFile(file, 'utf8'));
    return isExpired(entry) ? null : entry;
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`⚠️ Could not read the backup file ${path.basename(file)}: ${err.message}`);
    return null;
  }
}

/** Deletes files of `kind` older than `keepDays` (and stray temporary files), at most hourly. */
async function prune(kind) {
  if (clock() - (lastPrune.get(kind) ?? 0) < PRUNE_EVERY_MS) return;
  lastPrune.set(kind, clock());
  const folder = path.join(backupDir(), kind);
  try {
    for (const name of await fs.readdir(folder)) {
      const file = path.join(folder, name);
      const { mtimeMs } = await fs.stat(file);
      const limit = name.endsWith('.tmp') ? DAY_MS : settings.keepDays * DAY_MS;
      if (clock() - mtimeMs > limit) await fs.rm(file, { force: true });
    }
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`⚠️ Could not clean the backups of ${kind}: ${err.message}`);
  }
}

// --- Store ---

/**
 * Keeps `body` as the backup of `kind`/`id`. `dataDate` is the day it describes, if any.
 * Returns the entry. Never throws.
 */
export async function saveBackup(kind, id, body, dataDate = null) {
  const entry = { body, dataDate, savedAt: new Date(clock()).toISOString() };
  const text = JSON.stringify(entry);

  const file = filePath(kind, id);
  if (file) {
    try {
      await writeFile(file, text);
      await prune(kind);
    } catch (err) {
      console.warn(`⚠️ Could not write the backup file ${kind}/${path.basename(file)}: ${err.message}`);
    }
  }

  const client = getRedisClient();
  if (!client) return entry;
  try {
    await client.setEx(redisKey(kind, id), settings.keepDays * 86400, text);
    if (dataDate) {
      await client.zAdd(indexKey(kind), { score: dateScore(dataDate), value: id });
      const oldest = dateScore(addDays(new Date(clock()).toISOString().slice(0, 10), -settings.keepDays - 1));
      await client.zRemRangeByScore(indexKey(kind), 0, oldest);
    }
  } catch (err) {
    console.warn(`⚠️ Could not store the backup ${kind}:${id}: ${err.message}`);
  }
  return entry;
}

/** The backup of exactly `kind`/`id` (Redis first, then the file), or null. */
export async function getBackup(kind, id) {
  const client = getRedisClient();
  if (client) {
    try {
      const text = await client.get(redisKey(kind, id));
      if (text) return JSON.parse(text);
    } catch (err) {
      console.warn(`⚠️ Could not read the backup ${kind}:${id}: ${err.message}`);
    }
  }
  return readFile(filePath(kind, id));
}

/** The latest dated file of `kind` on or before `date`, or null. */
async function latestFile(kind, date) {
  let names;
  try {
    names = await fs.readdir(path.join(backupDir(), kind));
  } catch {
    return null;
  }
  const dates = names.map((name) => DATE_FILE.exec(name)?.[1]).filter((d) => d && d <= date).sort().reverse();
  for (const day of dates.slice(0, 5)) {
    const entry = await readFile(filePath(kind, day));
    if (entry) return entry;
  }
  return null;
}

/** The dated backup of `kind` with the latest date on or before `date`, or null. */
export async function latestBackup(kind, date) {
  const best = await latestFile(kind, date);
  const client = getRedisClient();
  if (!client) return best;
  try {
    const ids = await client.zRange(indexKey(kind), dateScore(date), 0, {
      BY: 'SCORE', REV: true, LIMIT: { offset: 0, count: 5 },
    });
    for (const id of ids) {
      const text = await client.get(redisKey(kind, id));
      if (!text) continue; // expired; the index is trimmed on the next save
      const entry = JSON.parse(text);
      return best && best.dataDate >= entry.dataDate ? best : entry;
    }
  } catch (err) {
    console.warn(`⚠️ Could not look up backups of ${kind}: ${err.message}`);
  }
  return best;
}

// --- Upstream health ---

/** A 404 means "no data"; anything else without a good answer means the upstream is in trouble. */
const isNoDataError = (err) => err.response?.status === 404;

const markDown = () => {
  downUntil = clock() + settings.retrySeconds * 1000;
};

export const upstreamDown = () => clock() < downUntil;

// --- The rule ---

const answer = (data, info) => ({ data, info });

const backupAnswer = (entry, reason, requestedDate) => answer(entry.body, {
  source: 'backup',
  reason,
  requestedDate: requestedDate ?? null,
  dataDate: entry.dataDate,
  savedAt: entry.savedAt,
  ...(reason === 'window' && { window: settings.window, timeZone: settings.timeZone }),
});

const findBackup = async (kind, id, date) =>
  (await getBackup(kind, id)) ?? (date ? latestBackup(kind, date) : null);

/** The local date (in the configured time zone) `days` from now, as YYYY-MM-DD. */
export const localDate = (days = 0) => addDays(localParts(clock()).date, days);

const isRecent = (date) => date >= addDays(localParts(clock()).date, -(settings.lookbackDays + 1));

/**
 * Loads `kind`/`id` through `load` (the normal path: cache, then upstream), or serves a backup.
 * @param {object}   options
 * @param {string}   options.kind      what the data is ('qc-summary', 'availability-day', ...)
 * @param {string}   options.id        which one; for dated kinds the date itself
 * @param {string}   [options.date]    the day asked for; enables "latest backup on or before it"
 * @param {() => Promise<{ data, cached: boolean }>} options.load
 * @param {(date: string) => Promise<{ data, cached: boolean }>} [options.loadDate]
 *   loads another day of a dated kind, used to look back for the latest day the upstream has
 * @param {(data) => boolean} [options.hasData]  whether an answer is worth showing and keeping
 * @param {boolean} [options.exact]  only a backup of exactly `id` may stand in (no other day, no
 *   lookback); `date` then only dates the copy. For answers about one chosen day, such as one
 *   day of a 7-day series or the QC detail of the day a user picked.
 * @returns {Promise<{ data, info }>}
 */
export async function withBackup({ kind, id, date, load, loadDate, hasData = (data) => data != null, exact = false }) {
  if (!settings.enabled) {
    const { data, cached } = await load();
    return answer(data, { source: cached ? 'cache' : 'live' });
  }

  const fallbackDate = exact ? null : date; // the day whose earlier copies may stand in
  const offline = inWindow() ? 'window' : upstreamDown() ? 'upstream_down' : null;
  if (offline) {
    const entry = await findBackup(kind, id, fallbackDate);
    if (entry) return backupAnswer(entry, offline, date);
  }

  let failure;
  let error;
  let result;
  const noDataKey = `${kind}:${id}`;
  if ((noData.get(noDataKey) ?? 0) > clock()) {
    failure = 'no_data';
  } else {
    try {
      result = await load();
      if (hasData(result.data)) {
        if (!result.cached) await saveBackup(kind, id, result.data, date ?? null);
        return answer(result.data, { source: result.cached ? 'cache' : 'live' });
      }
      failure = 'no_data';
    } catch (err) {
      error = err;
      failure = isNoDataError(err) ? 'no_data' : 'upstream_down';
      if (failure === 'upstream_down') markDown();
    }
    if (failure === 'no_data') rememberNoData(noDataKey);
  }

  // The upstream works but has nothing for this day yet: show the latest day it does have.
  if (failure === 'no_data' && fallbackDate && loadDate && settings.lookbackDays > 0 && isRecent(date)) {
    for (let back = 1; back <= settings.lookbackDays; back++) {
      const day = addDays(date, -back);
      const stored = await getBackup(kind, day);
      if (stored) return backupAnswer(stored, 'no_data', date);
      if ((noData.get(`${kind}:${day}`) ?? 0) > clock()) continue;
      try {
        const older = await loadDate(day);
        if (hasData(older.data)) {
          return backupAnswer(await saveBackup(kind, day, older.data, day), 'no_data', date);
        }
        rememberNoData(`${kind}:${day}`);
      } catch (err) {
        if (!isNoDataError(err)) {
          markDown();
          break;
        }
        rememberNoData(`${kind}:${day}`);
      }
    }
  }

  const entry = await findBackup(kind, id, fallbackDate);
  if (entry) return backupAnswer(entry, failure, date);
  if (error) throw error;
  if (result) return answer(result.data, { source: result.cached ? 'cache' : 'live' });
  // Remembered as "no data" and nothing kept: ask again, as without backups.
  const { data, cached } = await load();
  return answer(data, { source: cached ? 'cache' : 'live' });
}

/**
 * One `info` for an answer built from several (a 7-day series): the first backup if any part is
 * one, else cache when every part is, else live.
 */
export const combineSources = (infos) =>
  infos.find((info) => info.source === 'backup')
  ?? (infos.length > 0 && infos.every((info) => info.source === 'cache') ? { source: 'cache' } : { source: 'live' });

/** Puts `info` in `X-Data-*` response headers (the bodies of some endpoints are bare arrays). */
export const setSourceHeaders = (res, info) => {
  res.set('X-Data-Source', info.source);
  if (info.reason) res.set('X-Data-Reason', info.reason);
  if (info.requestedDate) res.set('X-Data-Requested-Date', info.requestedDate);
  if (info.dataDate) res.set('X-Data-Date', info.dataDate);
  if (info.savedAt) res.set('X-Data-Saved-At', info.savedAt);
  if (info.window) res.set('X-Data-Window', `${info.window} ${info.timeZone}`);
};

export const SOURCE_HEADERS = [
  'X-Data-Source', 'X-Data-Reason', 'X-Data-Requested-Date', 'X-Data-Date', 'X-Data-Saved-At', 'X-Data-Window',
];
