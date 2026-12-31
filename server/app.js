import 'dotenv/config';
import express, { json } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import path from 'path';
import { fileURLToPath } from 'url';

import { requireAuth, requireAdmin } from './middlewares/auth.js';
import { TRUST_PROXY } from './config/env.js';
import logger from './utils/logger.js';

import authRoutes from './routes/auth.routes.js';
import accountRoutes from './routes/account.routes.js';
import registrationRoutes from './routes/registration.routes.js';
import publicStasiunRoutes from './routes/public.stasiun.routes.js';
import publicStationHistoryRoutes from './routes/public.stasiunHistory.routes.js';
import publicAvailabilityRoutes from './routes/public.availability.routes.js';
import publicQcRoutes from './routes/public.qc.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import latencyHistoryRoutes from './routes/latencyHistory.routes.js';

import qcRoutes from './routes/qc.routes.js';
import qcImageRoutes from './routes/qcImage.routes.js';
import stasiunRoutes from './routes/stasiun.routes.js';
import documentsRoutes from './routes/documents.routes.js';
import stasiunHistoryRoutes from './routes/stasiunHistory.routes.js';
import availabilityRoutes from './routes/availability.routes.js';
import signalRoutes from './routes/signal.routes.js';
import latencyRoutes from './routes/latency.routes.js';
import rabcRoutes from './routes/rabc.routes.js';
import { SOURCE_HEADERS } from './services/upstreamBackup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED_ORIGINS = [
  'http://localhost:5173', // Vite dev server
  'http://localhost:4173', // Vite preview
  'http://202.90.198.104:9090', // production, with port
  'http://202.90.198.104',
];

const app = express();
app.set('trust proxy', TRUST_PROXY);

// Pictures may be shown by the client even when it is served from another site.
const SHAREABLE = { 'Cross-Origin-Resource-Policy': 'cross-origin' };

// Uploaded files are user content: never sniff their type, and never let one run as a page.
const UPLOAD_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  ...SHAREABLE,
};

// Security headers on every response; also removes X-Powered-By. This is an API, so nothing it
// returns may load other content or be put in a frame.
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'same-site' },
  frameguard: { action: 'deny' },
}));

app.use(json());
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads'), {
  setHeaders: (res) => {
    for (const [name, value] of Object.entries(UPLOAD_HEADERS)) res.setHeader(name, value);
  },
}));
app.use(
  cors({
    origin: ALLOWED_ORIGINS,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: SOURCE_HEADERS, // where QC and availability data came from (live, cache, backup)
    credentials: true, // the session cookie must be allowed through
  })
);
app.use(cookieParser());

// ---- Anonymous routes. The order of the mounts below is the access control. ----
app.use('/api/user', authRoutes);
app.use('/api/stasiun/public', publicStasiunRoutes);
app.use('/api/history/public', publicStationHistoryRoutes);
app.use('/api/image/public', (req, res, next) => {
  res.set(SHAREABLE);
  next();
});
app.use('/api/image/public', qcImageRoutes);
app.use('/api/qc/public', publicQcRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/latency/history', latencyHistoryRoutes);
app.use('/api/availability/public', publicAvailabilityRoutes);

// ---- Everything from here on requires a session. ----
app.use(requireAuth);

app.use('/api/account', accountRoutes);
// "public" in the path is historical: it is kept so existing callers keep their URL.
app.use('/api/register/public', requireAdmin, registrationRoutes);
app.use('/api/qc', qcRoutes);
app.use('/api/qc', qcImageRoutes);
app.use('/api/stasiun', stasiunRoutes);
app.use('/api/stasiun', documentsRoutes);
app.use('/api/station-history', stasiunHistoryRoutes);
app.use('/api/availability', availabilityRoutes);
app.use('/api/signal', signalRoutes);
app.use('/api', latencyRoutes);
app.use('/api/rabc', rabcRoutes);

app.use((err, req, res, next) => {
  logger.error('Error', {
    message: err.message,
    stack: err.stack,
    method: req.method,
    url: req.originalUrl,
  });
  res.status(500).json({ error: 'Internal Server Error' });
});

export default app;
