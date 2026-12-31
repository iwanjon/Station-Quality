// scripts/scheduler.js

import 'dotenv/config';
import cron from 'node-cron';
import { runLatencyTask } from './fetchLatencyHistory.js';
import { runAvailabilityTask } from './fetchAvailabilityHistory.js';
import dayjs from 'dayjs';
import { UPSTREAM_BACKUP } from '../config/env.js';
import { warmUpBackups, warmupSchedules } from '../services/backupWarmup.js';

/**
 * Fungsi helper untuk menjalankan tugas dengan mekanisme coba-lagi (retry).
 * Ini berguna untuk menangani kondisi di mana server belum siap saat scheduler dimulai.
 * @param {Function} task - Fungsi async yang akan dijalankan.
 * @param {number} retries - Jumlah maksimum percobaan.
 * @param {number} delay - Jeda waktu antar percobaan (dalam milidetik).
 */
async function runTaskWithRetry(task, retries = 5, delay = 10000) {
  for (let i = 1; i <= retries; i++) {
    try {
      // Coba jalankan tugas
      console.log(`\n[${dayjs().format('YYYY-MM-DD HH:mm:ss')}] 🚀 Percobaan ke-${i} menjalankan tugas...`);
      await task();
      return; // Jika berhasil, hentikan percobaan lebih lanjut.
    } catch (error) {
      // Jika gagal, tampilkan peringatan dan tunggu sebelum mencoba lagi.
      console.warn(`[${dayjs().format('YYYY-MM-DD HH:mm:ss')}] ⚠️  Percobaan ke-${i} gagal. Mencoba lagi dalam ${delay / 1000} detik...`);
      if (i === retries) {
        console.error('❌ Semua percobaan gagal. Tugas dibatalkan.', error);
        process.exit(1); // Keluar dengan error agar PM2 bisa menanganinya.
      }
      await new Promise(res => setTimeout(res, delay));
    }
  }
}

console.log(`[${dayjs().format('YYYY-MM-DD HH:mm:ss')}] 🕒 Penjadwal (Scheduler) diaktifkan.`);
console.log('Menunggu jadwal tugas berikutnya...');

// Jadwalkan tugas untuk berjalan SETIAP HARI PUKUL 14:00 UTC SIANG (14.00 - 07.00).
cron.schedule('0 14 * * *', () => {
  console.log(`\n[${dayjs().format('YYYY-MM-DD HH:mm:ss')}] 🔔 Waktu tugas terjadwal tercapai!`);
  // Jalankan tugas terjadwal juga dengan mekanisme coba-lagi
  runTaskWithRetry(runAvailabilityTask, 3, 5000);
  runTaskWithRetry(runLatencyTask, 3, 5000);
}, {
  scheduled: true,
  timezone: "Asia/Jakarta"
});

// Backup warm-up (services/backupWarmup.js): keeps fresh copies of what the pages ask for while the
// upstream API is off at night. It never stops the scheduler: failures are only logged.
async function runBackupWarmup() {
  const started = Date.now();
  console.log(`\n[${dayjs().format('YYYY-MM-DD HH:mm:ss')}] 🗄️  Backup warm-up started.`);
  try {
    const report = await warmUpBackups();
    if (!report) return console.log('UPSTREAM_BACKUP is off; nothing to do.');
    const seconds = Math.round((Date.now() - started) / 1000);
    console.log(`🗄️  Backup warm-up done in ${seconds} s: ${report.saved.length} saved, `
      + `${report.noData.length} without data, ${report.failed.length} failed.`);
    for (const failure of report.failed.slice(0, 10)) console.warn(`   ⚠️ ${failure}`);
  } catch (error) {
    console.error('❌ Backup warm-up failed:', error.message);
  }
}

if (UPSTREAM_BACKUP.enabled) {
  const schedules = warmupSchedules(UPSTREAM_BACKUP.warmupAt);
  for (const expression of schedules) {
    cron.schedule(expression, runBackupWarmup, { scheduled: true, timezone: UPSTREAM_BACKUP.timeZone });
  }
  console.log(schedules.length > 0
    ? `🗄️  Backup warm-up daily at ${UPSTREAM_BACKUP.warmupAt} (${UPSTREAM_BACKUP.timeZone}).`
    : '🗄️  Backup warm-up is off (UPSTREAM_BACKUP_WARMUP_AT).');
}

// Jalankan tugas ini SATU KALI SAJA saat aplikasi pertama kali dimulai.
// Ini berguna untuk mengisi data hari ini tanpa harus menunggu jadwal.
runTaskWithRetry(runAvailabilityTask);
runTaskWithRetry(runLatencyTask);