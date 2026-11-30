// Scheduled task: store yesterday's mean availability of every station.

import axios from 'axios';
import dayjs from 'dayjs';
import { Op } from 'sequelize';
import { Stasiun, Availability } from '../models/index.js';
import { API_BASE_URL, API_KEY } from '../config/env.js';

const log = (message) => console.log(`[${dayjs().format('YYYY-MM-DD HH:mm:ss')}] ${message}`);

/**
 * Mean of the channels that delivered data in one upstream record, or null if none did.
 * Unlike the live endpoint (services/availability.service.js), zero channels are ignored here.
 */
export function dailyMean(record) {
  if (!record) return null;
  const values = Object.keys(record)
    .filter((key) => /[NEZ]$/.test(key))
    .map((key) => parseFloat(record[key]) || 0)
    .filter((value) => value > 0);
  if (values.length === 0) return null;
  const sum = values.reduce((total, value) => total + value, 0);
  return Math.round((sum / values.length) * 100) / 100;
}

/** Ids of the stations that already have a row for `date` (YYYY-MM-DD). */
const stationsAlreadyStored = async (date) => {
  const start = dayjs(date).startOf('day');
  const rows = await Availability.findAll({
    attributes: ['stasiun_id'],
    where: {
      tanggal: {
        [Op.gte]: start.format('YYYY-MM-DD HH:mm:ss'),
        [Op.lt]: start.add(1, 'day').format('YYYY-MM-DD HH:mm:ss'),
      },
    },
    raw: true,
  });
  return new Set(rows.map((row) => row.stasiun_id));
};

/** Errors are rethrown so that the scheduler can retry. */
export async function runAvailabilityTask() {
  log('🚀 Memulai tugas pengambilan data availability...');

  try {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const targetDate = yesterday.toISOString().split('T')[0]; // YYYY-MM-DD (UTC)

    log(`📅 Mengambil data availability untuk tanggal: ${targetDate}`);
    const response = await axios.get(`${API_BASE_URL}/qc/data/availability/`, {
      headers: { Authorization: `Bearer ${API_KEY}`, Accept: 'application/json' },
      params: { start_date: targetDate, end_date: targetDate },
      timeout: 90000,
    });
    const upstream = response.data.data;
    log(`✅ API mengembalikan ${Object.keys(upstream).length} stasiun untuk ${targetDate}`);

    const stations = await Stasiun.findAll({
      attributes: ['stasiun_id', 'kode_stasiun'],
      where: { status: { [Op.ne]: 'dismantled' } },
      order: [['kode_stasiun', 'ASC']],
      raw: true,
    });
    if (stations.length === 0) {
      log('🟡 Tidak ada stasiun yang ditemukan di database');
      return;
    }

    // One query for what exists and one INSERT for the rest, instead of two per station.
    const stored = await stationsAlreadyStored(targetDate);
    const rows = stations
      .filter((station) => !stored.has(station.stasiun_id))
      .map((station) => ({
        stasiun_id: station.stasiun_id,
        tanggal: targetDate,
        nilai_availability: dailyMean(upstream[station.kode_stasiun]?.[0]),
      }));
    if (rows.length > 0) await Availability.bulkCreate(rows);

    log(`✅ Selesai untuk ${targetDate}: ${rows.length} record dimasukkan, `
      + `${stations.length - rows.length} sudah ada (dilewati)`);
  } catch (error) {
    console.error(`[${dayjs().format('YYYY-MM-DD HH:mm:ss')}] ❌ Gagal menjalankan tugas:`, error.message);
    throw error;
  }
}
