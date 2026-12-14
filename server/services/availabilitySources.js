import mysql from 'mysql2/promise';
import { apiGetJson, toPath } from './externalApi.js';

const CURRENT_START = '2025-01-01';
const ARCHIVE_END = '2024-12-31';
let archivePool;

async function readArchive(range, stationCode) {
  const env = process.env;
  if (!env.AVAIL_ARCHIVE_HOST || !env.AVAIL_ARCHIVE_USER || !env.AVAIL_ARCHIVE_PASSWORD) {
    throw new Error('The availability archive connection is not configured');
  }
  archivePool ??= mysql.createPool({
    host: env.AVAIL_ARCHIVE_HOST,
    port: Number(env.AVAIL_ARCHIVE_PORT || 3306),
    user: env.AVAIL_ARCHIVE_USER,
    password: env.AVAIL_ARCHIVE_PASSWORD,
    database: env.AVAIL_ARCHIVE_DATABASE || 'seiscomp3',
    connectionLimit: 4,
    dateStrings: true,
  });

  const params = [range.start_date, range.end_date];
  if (stationCode) params.push(stationCode);
  let rows;
  try {
    [rows] = await archivePool.execute(`
      SELECT sta_code, DATE(date) AS day, chanel, AVG(avail) AS value
      FROM log_availstasiun
      WHERE date >= ? AND date < DATE_ADD(?, INTERVAL 1 DAY)
        ${stationCode ? 'AND sta_code = ?' : ''}
      GROUP BY sta_code, DATE(date), chanel
      ORDER BY sta_code, day, chanel`, params);
  } catch {
    throw new Error('Could not read historical availability from the archive');
  }

  const data = Object.create(null);
  for (const row of rows) {
    if (!row.sta_code) continue;
    const records = data[stationCode || row.sta_code] ??= [];
    let record = records.at(-1);
    if (record?.timestamp !== row.day) {
      record = { timestamp: row.day };
      records.push(record);
    }
    const channel = row.chanel?.trim().toUpperCase();
    if (channel && /[NEZ]$/.test(channel) && row.value != null) record[channel] = row.value;
  }
  return data;
}

async function readCurrent(range, stationCode) {
  const path = '/qc/data/availability/' + (stationCode ? toPath(stationCode) : '');
  const { data } = await apiGetJson(path, { params: range, timeout: stationCode ? 30000 : 90000 });
  return stationCode ? { [stationCode]: data.data ?? [] } : data.data;
}

export async function loadAvailability(range, stationCode, archive = readArchive, current = readCurrent) {
  if (range.start_date >= CURRENT_START) return current(range, stationCode);
  if (range.end_date <= ARCHIVE_END) return archive(range, stationCode);

  const [historical, recent] = await Promise.all([
    archive({ ...range, end_date: ARCHIVE_END }, stationCode),
    current({ ...range, start_date: CURRENT_START }, stationCode).catch(error => {
      if (stationCode && error.response?.status === 404) return {};
      throw error;
    }),
  ]);
  const combined = { ...historical };
  for (const [code, records] of Object.entries(recent)) {
    combined[code] = [...(historical[code] ?? []), ...records];
  }
  return combined;
}
