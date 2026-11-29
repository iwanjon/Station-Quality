// How many stations were reachable on each day, from the SLMON snapshots.
import dayjs from 'dayjs';
import { Op } from 'sequelize';
import { LatencyHistory } from '../models/index.js';

const OFF_SECONDS = 86400;

/**
 * A station is off when `latency1` is missing, or the smallest of its first three latencies is a day
 * or more. With `latency1` present but another of the three missing, it counts as neither.
 * @returns {'ON'|'OFF'|null}
 */
export const latencyState = ({ latency1, latency2, latency3 }) => {
  if (latency1 === null) return 'OFF';
  if (latency2 === null || latency3 === null) return null;
  return Math.min(latency1, latency2, latency3) >= OFF_SECONDS ? 'OFF' : 'ON';
};

/**
 * Counts per day, oldest first, using only the newest record of each station on each day.
 * @param {object[]} rows records ordered newest first
 */
export function summarizeDailyLatency(rows) {
  const counted = new Set();
  const days = new Map();
  for (const row of rows) {
    const date = dayjs(row.recorded_at).format('YYYY-MM-DD');
    const key = `${date} ${row.sta.toUpperCase()}`;
    if (counted.has(key)) continue;
    counted.add(key);

    if (!days.has(date)) days.set(date, { date, ON: 0, OFF: 0 });
    const state = latencyState(row);
    if (state) days.get(date)[state] += 1;
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** The report for the days since `daysBack` days ago. */
export async function dailyLatencyReport(daysBack = 7) {
  const rows = await LatencyHistory.findAll({
    attributes: ['sta', 'latency1', 'latency2', 'latency3', 'recorded_at'],
    where: { recorded_at: { [Op.gte]: dayjs().subtract(daysBack, 'day').startOf('day').toDate() } },
    order: [['recorded_at', 'DESC']],
    raw: true,
  });
  return summarizeDailyLatency(rows);
}
