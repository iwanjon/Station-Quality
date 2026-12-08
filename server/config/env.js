// Settings that more than one module needs. Values are read once, at start-up.
import 'dotenv/config';

const env = process.env;

/** MySQL connection. The `DB_*` names are older spellings that are still accepted. */
export const DATABASE = {
  host: env.MYSQL_HOST || env.DB_HOST || 'localhost',
  port: Number(env.MYSQL_PORT) || 3306,
  user: env.MYSQL_USER || env.DB_USER || 'root',
  password: env.MYSQL_PASS || env.DB_PASS || 'admin',
  name: env.MYSQL_NAME || env.DB_NAME || 'station_quality_control',
  /** `DB_LOG=true` prints every SQL statement. It can include personal data: development only. */
  logging: env.DB_LOG === 'true',
};

// Where the latency task reads the SLMON feed from: this server's own endpoint.
export const LATENCY_SOURCE_URL =
  env.LATENCY_SOURCE_URL || 'http://localhost:5000/api/dashboard/slmon/laststatus';

export const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_fallback_key';
export const SESSION_HOURS = 8;

/** Failed logins allowed per window before the server answers 429. */
export const LOGIN_LIMIT = {
  windowMinutes: 15,
  perAccountAndAddress: Number(env.LOGIN_MAX_ATTEMPTS) || 10,
  perAddress: 50,
  perAccount: 100,
};

/**
 * Number of reverse proxies in front of the server. The client address, which the login limit
 * relies on, is taken from X-Forwarded-For when this is above 0. Set `TRUST_PROXY=0` if clients
 * connect directly, or they can fake their address.
 */
export const TRUST_PROXY = env.TRUST_PROXY === undefined || env.TRUST_PROXY === ''
  ? 1
  : Number(env.TRUST_PROXY) || 0;

export const API_BASE_URL = process.env.API_BASE_URL;
export const API_KEY = process.env.API_KEY;

export const SLMON_URL = process.env.SLMON_URL;

// How long a history refresh may take in history_app: one metadata download and a plot per channel.
export const HISTORY_APP_TIMEOUT_MS = Number(process.env.HISTORY_APP_TIMEOUT_MS) || 120000;

// Used only by routes/signal.routes.js, separately from API_BASE_URL and API_KEY.
export const SIGNAL_UPSTREAM = {
  url: process.env.SIGNAL_UPSTREAM_URL,
  token: process.env.SIGNAL_UPSTREAM_TOKEN,
};

// Reported once at start-up, rather than only as a failed request later.
for (const name of ['SLMON_URL', 'SIGNAL_UPSTREAM_URL', 'SIGNAL_UPSTREAM_TOKEN']) {
  if (!process.env[name]) {
    console.warn(`⚠️ ${name} is not set; the feature that needs it will fail.`);
  }
}
