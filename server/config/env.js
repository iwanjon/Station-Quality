// Settings that more than one module needs. Values are read once, at start-up.
import 'dotenv/config';

export const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_fallback_key';
export const SESSION_HOURS = 8;

export const API_BASE_URL = process.env.API_BASE_URL;
export const API_KEY = process.env.API_KEY;

export const SLMON_URL = process.env.SLMON_URL;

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
