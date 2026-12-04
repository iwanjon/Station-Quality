// Scheduled task: store a snapshot of the SLMON latency feed.

import axios from 'axios';
import dayjs from 'dayjs';
import { LatencyHistory } from '../models/index.js';
import { LATENCY_SOURCE_URL } from '../config/env.js';

const log = (message) => console.log(`[${dayjs().format('YYYY-MM-DD HH:mm:ss')}] ${message}`);

/** Converts "5h", "10m", "3d" or "7" to seconds; "NA" and anything unreadable give null. */
export const parseLatencyToSeconds = (latencyString) => {
  if (!latencyString || typeof latencyString !== 'string' || latencyString.toUpperCase() === 'NA') {
    return null;
  }
  const value = parseFloat(latencyString);
  if (isNaN(value)) return null;

  if (latencyString.endsWith('h')) return value * 3600;
  if (latencyString.endsWith('d')) return value * 24 * 60 * 60;
  if (latencyString.endsWith('m')) return value * 60;

  return value; // no unit: seconds
};

/** The latency columns hold whole seconds. */
const wholeSeconds = (latencyString) => {
  const seconds = parseLatencyToSeconds(latencyString);
  return seconds === null ? null : Math.round(seconds);
};

/** One SLMON GeoJSON feature as a `latency_history` row. */
export function toLatencyRow({ properties: p, geometry }) {
  const [longitude, latitude] = geometry.coordinates ?? [];
  return {
    sta: p.sta,
    ipaddr: p.ipaddr,
    net: p.net,
    time_from_api: p.time ? dayjs(p.time).format('YYYY-MM-DD HH:mm:ss') : null,
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`latency${n}`, wholeSeconds(p[`latency${n}`])])),
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`ch${n}`, p[`ch${n}`]])),
    location: p.location,
    provin: p.provin,
    uptbmkg: p.uptbmkg,
    longitude: longitude ? parseFloat(longitude) : null,
    latitude: latitude ? parseFloat(latitude) : null,
  };
}

/** Errors are rethrown so that the scheduler can retry. */
export async function runLatencyTask() {
  log('🚀 Memulai tugas pengambilan data latensi...');

  try {
    const response = await axios.get(LATENCY_SOURCE_URL);
    // A stale answer is an old copy served because SLMON failed: storing it would record old
    // latencies as new. Treat it as a failure so that the scheduler retries.
    if (response.data?.stale) throw new Error('The SLMON feed is stale (SLMON could not be reached)');
    const features = response.data?.features;
    if (!features || features.length === 0) {
      console.log('🟡 Tidak ada data latensi yang ditemukan dari API.');
      return;
    }

    const rows = features.map(toLatencyRow);
    await LatencyHistory.bulkCreate(rows); // a single INSERT
    log(`✅ Berhasil menyimpan ${rows.length} data latensi ke database.`);
  } catch (error) {
    console.error(`[${dayjs().format('YYYY-MM-DD HH:mm:ss')}] ❌ Gagal menjalankan tugas:`, error.message);
    throw error;
  }
}
