// Test environment. Import this before anything that reads the application's settings.
//
// Tests DELETE every table of the test database, so its name must end in "_test" or "_dummy" and
// must differ from the database in .env.
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import dotenv from 'dotenv';

export const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// .env supplies the MySQL host and login only; everything else is replaced below.
const envFile = path.join(SERVER_DIR, '.env');
const fromFile = fs.existsSync(envFile) ? dotenv.parse(fs.readFileSync(envFile)) : {};
for (const key of ['MYSQL_HOST', 'MYSQL_PORT', 'MYSQL_USER', 'MYSQL_PASS']) {
  const value = process.env[`TEST_${key}`] ?? process.env[key] ?? fromFile[key];
  if (value !== undefined) process.env[key] = value;
}

export const TEST_DB = process.env.TEST_DB_NAME || 'stas_dummy';
const realDatabase = fromFile.MYSQL_NAME ?? '';
if (!/(_test|_dummy)$/i.test(TEST_DB) || TEST_DB.toLowerCase() === realDatabase.toLowerCase()) {
  throw new Error(`Refusing to test against "${TEST_DB}": use a throwaway database ending in _test or _dummy.`);
}

Object.assign(process.env, {
  NODE_ENV: 'test',
  MYSQL_NAME: TEST_DB,
  DB_LOG: process.env.DB_LOG ?? 'false', // printed only together with TEST_VERBOSE
  JWT_SECRET: 'test-only-secret-that-is-long-enough-0123456789',
  REDIS_URL: 'redis://127.0.0.1:1', // nothing listens here: the app must work without Redis
  UPSTREAM_BACKUP: 'false', // tests/integration/backup.test.js switches it on itself
  API_KEY: 'test-api-key',
  SIGNAL_UPSTREAM_TOKEN: 'test-signal-token',
  HISTORY_APP_STATION_HISTORY_PATH: 'stasiun_history',
  HISTORY_APP_FORWARD: 'http://history.example.test',
  HISTORY_APP_TIMEOUT_MS: '1500',
  // Replaced by the fake upstream once it listens; never the real services.
  API_BASE_URL: 'http://127.0.0.1:1/api',
  SLMON_URL: 'http://127.0.0.1:1/slmon',
  SIGNAL_UPSTREAM_URL: 'http://127.0.0.1:1/signal',
  HISTORY_APP: 'http://127.0.0.1:1',
  LATENCY_SOURCE_URL: 'http://127.0.0.1:1/slmon',
});

// The application logs a lot. Set TEST_VERBOSE=1 to see it.
export const VERBOSE = Boolean(process.env.TEST_VERBOSE);
if (!VERBOSE) {
  for (const method of ['log', 'info', 'warn', 'error']) console[method] = () => {};
}
