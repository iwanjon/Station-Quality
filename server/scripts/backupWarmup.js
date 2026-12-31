// One backup warm-up now (the scheduler runs it daily at UPSTREAM_BACKUP_WARMUP_AT):
//   npm run backup:warmup
import 'dotenv/config';
import { warmUpBackups } from '../services/backupWarmup.js';
import { sequelize } from '../models/index.js';

const waitForRedis = () => new Promise((resolve) => setTimeout(resolve, 1500)); // it connects in the background

try {
  await waitForRedis();
  const started = Date.now();
  const report = await warmUpBackups();
  if (!report) {
    console.log('UPSTREAM_BACKUP is off; nothing to do.');
  } else {
    console.log(`Done in ${Math.round((Date.now() - started) / 1000)} s: ${report.saved.length} saved, `
      + `${report.noData.length} without data, ${report.failed.length} failed.`);
    const kinds = (labels) => Object.entries(labels.reduce((counts, label) => {
      const kind = label.split(' ')[0].replace(/:$/, '');
      counts[kind] = (counts[kind] ?? 0) + 1;
      return counts;
    }, {})).map(([kind, count]) => `${kind} ${count}`).join(', ');
    console.log(`Saved: ${kinds(report.saved) || '-'}`);
    console.log(`Without data: ${kinds(report.noData) || '-'}`);
    for (const failure of report.failed.slice(0, 10)) console.warn(`Failed: ${failure}`);
  }
} catch (error) {
  console.error('Backup warm-up failed:', error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
  process.exit();
}
