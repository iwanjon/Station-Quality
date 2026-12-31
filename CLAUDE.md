# CLAUDE.md

Guidance for Claude Code and developers working in this repository.

## Project

Station Quality Control: a dashboard for BMKG (Indonesia) seismic stations. It shows station
metadata and maps, daily data quality, availability, latency, PSD and signal images, instrument
response history, and per-station documents and photos.

Domain terms (kept in Indonesian in code and schema): `stasiun` station, `kode_stasiun` station
code, `jaringan` network group, `net` FDSN network (`IA`, `II`), `provinsi` province, `upt`
operating unit responsible for stations, `lintang`/`bujur`/`elevasi` lat/lon/elevation.
Quality results from the upstream API are `Baik` / `Cukup Baik` / `Buruk`.
Station `status` is `aktif`, `nonaktif` or `dismantled`.

## Layout

**`client/` and `server/` are the main project.** `history_app/` is an additional backend that
still matters. The Django admin is **out of scope until the owner says otherwise**.

| Path | What it is | Port |
|---|---|---|
| `client/` | React 19, TypeScript, Vite 7, Tailwind 4 | 5173 |
| `server/` | Express 5 API (ESM), MySQL through Sequelize 6, Redis, PM2 scheduler | 5000 |
| `history_app/` | FastAPI service: station metadata files from BMKG (`INV_URL`) via ObsPy | 8000 |
| `privat_dashboard/adminpanel/` | Django admin over the same MySQL schema (skip for now) | |
| `packages/station-sidebar/` | Shared sidebar (menu, look, component), installed by `client/` and the waveform viewer | |
| root `*.py`, `test_station.csv` | One-off import helpers and a CSV import sample | |

```
browser -> client -> server (Express) -> MySQL, Redis
                          |-> QC API (API_BASE_URL): QC detail/summary, availability, latency, PSD/signal images
                          |-> SLMON JSON feed (SLMON_URL)
                          '-> history_app -> BMKG metadata files (INV_URL), writes stasiun_history + response plots
```

The sidebar also links to two separate apps (equipment inventory, waveform viewer) through
`VITE_INVENTARIS_ALAT_URL` (local: 8080) and `VITE_WAVEFORM_VIEWER_URL` (local: 5174).

`readme.md`, `server/readme.md`, `client/README.md` and `.github/copilot-instructions.md` are
outdated or template text (they mention CRA, port 3000, no auth). Trust the code and this file.

## Local setup (default configuration)

Windows 11. Set by the owner on 2026-11-28.

| Item | Value |
|---|---|
| Database engine | MySQL 8.0 on `localhost:3306` |
| Database | `station_quality_control_25_06_2026` for **every backend** |
| MySQL login | user `root`, password `admin` (local development only; same as `docker-compose.yml`) |
| Express | port 5000 |
| history_app | port 8000 |
| React client | port 5173 |
| Redis | not running; the server works without it |
| App test account | `user01`, role `administrator` (2026-11-29). Password is not stored in the repo; ask the owner |

The database name lives in `server/.env` (`MYSQL_NAME`), `history_app/.env`
(`SQLALCHEMY_DATABASE_URL`) and `privat_dashboard/adminpanel/.env` (`DATABASE_URL`). **Change all
of them together, and update `history_app` `INV_URL` to match** (see the data-loss trap below).

Start the three services, each in its own terminal:

```powershell
cd server;      npm run dev
cd history_app; conda activate py313; uvicorn main:app --reload --port 8000
cd client;      npm run dev
```

Open http://localhost:5173. Health checks: `http://localhost:8000/healthy` and
`http://localhost:5000/api/stasiun/public/recent-updates`.

### Problems specific to this machine

- **Large responses stall through the dev proxy.** Dashboard, availability and other pages can sit
  loading forever. Cause: on this PC, a large localhost response sent with `Connection: close`
  never delivers its last few KB. It reproduces with a bare Python or Node server (Node 22 and 24),
  so it is not project code. AVG Antivirus is installed and is the first suspect (unconfirmed). It also
  replaces HTTPS certificates, so Python `https` calls fail here with `CERTIFICATE_VERIFY_FAILED`.
  Keep-alive requests never stalled. Workaround, tested as a runtime override but **not yet applied**
  to `vite.config.ts`:

  ```ts
  import http from 'node:http'
  // server.proxy['/api']
  { target: 'http://localhost:5000', changeOrigin: true, agent: new http.Agent({ keepAlive: true }) }
  ```

- Vite uses about 75% of a CPU core while idle because file-watch polling (`DEV_WATCH_POLLING`,
  100 ms, on by default) also polls `public/plot`. With polling off it is near zero. Polling does
  not cause the stalls.
- Scripts calling `http://localhost` can wait about 2 s per new connection (IPv6 tried first).
  Prefer `127.0.0.1` in test tooling.

## Commands

### server (run from `server/`)

```bash
npm install
npm run dev              # node --watch
npm start
npm test                 # all server tests (needs the database stas_dummy)
npm run test:perf        # query counts and response times
npm run test:all         # tests, performance and npm audit
npm run migrate          # needs DB_MIGRATE=true
npm run migrate:status
npm run seed             # needs DB_SEED=true; never changes existing rows
npm run db:check         # models against the real tables
node scripts/scheduler.js
npm run backup:warmup    # fetch and keep the night's backup copies now (see "Backup warm-up")
npm run admin:create -- <username>           # promote an existing user to administrator
npm run admin:create -- <username> <email>   # create one; set ADMIN_PASSWORD (12+ characters)
npm run role:permissions                     # roles and what they may do
npm run role:permissions -- <role> grant|revoke <permission...>
```

Guides: `server/TESTING.md` and `server/DATABASE.md`. **`npm test` erases the test database**
(`TEST_DB_NAME`, default `stas_dummy`). Run only one test command at a time.

Changes the real schema, get approval first: `npm run migrate` and `npm run migrate:undo`.

### client (run from `client/`)

```bash
npm install
npm run dev
npm run build:vite       # bundle without type check
npm run build            # tsc -b && vite build
npm run lint
```

### Python: conda envs

| Code | Conda env | Python | State on 2026-11-28 |
|---|---|---|---|
| `history_app/` | `py313` | 3.13 | ready; satisfies all of `requirements.txt` |
| `privat_dashboard/adminpanel/` | `django314` | 3.14 | ready (Django 6.0.3, django-environ, mysqlclient, bcrypt) |
| root `*.py` and ad hoc tooling | `py313` | 3.13 | ready |

Interpreters are at `C:\Users\AXIOO\miniconda3\envs\<env>\python.exe`. Do not use base. Ask before
installing packages. A `history-app` env also exists but is empty and not used.

#### history_app

```powershell
cd history_app           # required: imports, .env and static/ are cwd-relative
conda activate py313
uvicorn main:app --reload --port 8000

# cron-style maintenance scripts (they call the running services over HTTP)
python station_history_filler.py --config <env file with RANGE=start:end>
python station_update_accelero.py --config <env file with RANGE=start:end>
python station_quality_filler.py --config <env file>
python station_location_correction.py
python update_slmon_digitizer.py            # --config defaults to .env_update_slmon
```

`py313` is a large shared env with SQLAlchemy 1.4. Most requirements are unpinned, so a fresh
install (including the Docker build) can resolve newer major versions such as SQLAlchemy 2.x. Keep
code compatible with both, and do not upgrade packages in `py313` without asking.

#### privat_dashboard (Django admin, skip for now)

`conda activate django314`, then `python manage.py check` (passes). `settings.py` forces the
`/private/admin` prefix for the production proxy, so plain `runserver` is expected to break
redirects (not tried). No requirements file; `db_manager` models are `managed = False`.

### Docker

`docker-compose up -d --build` starts MySQL 8, Redis, `server-app`, `history-app` and `client`.
See "Docker caveats" before relying on it.

## Test status (2026-11-28)

`server/` has a test suite (`server/tests/`, `node:test`). `history_app/tests` (pytest, 2026-12-07)
runs the endpoints on a temporary SQLite database with a fake BMKG: from `history_app/`,
`python -m pytest tests` in `py313`. `client/` has none; results below without a suite come from
temporary scripts that are not committed.

**ORM migration (2026-11-29).** All server SQL was replaced by Sequelize. Old and new servers were
compared on a copy of the real data (182 requests, the scheduled tasks and the admin script): the
only differences were `GET /api/station-history/station/:id` now working, one database error text,
and unquoted file names in `Content-Disposition` (package update). Migrating a copy of the real
database left all 25 existing tables unchanged. Single requests take about the same time, the
latency report is about twice as fast, small requests under load are somewhat slower.
After the security fixes the same day: 162 server tests pass, 4 `todo` (known gaps), 16
performance tests pass, `npm audit` reports nothing, and a headless browser run of the client
against the new server passed (login, photos, plots, logout, login limit).

The server refactor and the S1-S5 fixes were verified earlier the same way.

Earlier results (2026-11-28, before the ORM migration):

| Area | Result |
|---|---|
| `history_app` reads, `/stations/process` | Work |
| `history_app` history upsert (sample inventory in place of FDSN) | Works; a second run adds duplicates only for some start dates (H2 in `docs/next-fixes.md`) |
| History update, location and accelerometer refresh with live FDSN | **Fail**: BMKG returns HTTP 523 (origin unreachable) and redirects http to https |
| Client routes in headless Edge, login and logout | All routes render; data pages can stall on the dev proxy (see above) |
| `npm run build` (`tsc -b && vite build`) | Works since the client refactor (it failed on 38 type errors before) |
| `npm run lint` | Runs (config fixed), reports 34 errors and 6 warnings, mostly `any` and React hook rules; 118 problems before the refactor |

The client was refactored on 2026-11-28 and checked by building the old and new code and driving
both in headless Edge against the same recorded API data: 168 steps over every route and most
interactions, plus 54 click-outside steps. No differences in page content (ignoring whitespace in
map marker HTML), screenshots, API requests, downloads, dialogs, storage or console errors. Writes
were never forwarded to the real server. The switched-off charts in
`components/station-detail/StationTimeSeries.tsx` were not exercised.

Not tested: the cron timing of the scheduler, filler scripts, Django admin, Docker.

Data observations: `/api/latency/history/7days` is empty because `latency_history` ends 2026-06-24
(scheduler not running). Only 27 of about 9,200 history rows have their response image on this
disk, so "View Image" falls back to a placeholder for most stations.

### Testing safely

- Before any history update, confirm `INV_URL` equals the `metadata_XML_path` row.
- Server changes: use `npm test`, which works on the throwaway database only.
- Other write tests against the real database: copy the tables first, restore afterwards, and
  compare `CHECKSUM TABLE`. Use a temporary user and delete it.
- Without Redis, one visit to Station Quality or Station Performance sends a site-detail request to
  the upstream API for every station (over 1,000 in dev). Avoid repeating it needlessly.

## Environment variables

Never print or commit secret values. `.gitignore` excludes `.env*` and `*.env` except names ending
in `.env.example`; keep only placeholders in those.

| File | Keys |
|---|---|
| `server/.env` | `MYSQL_HOST/PORT/USER/PASS/NAME`, optional `DB_LOG`, `TEST_DB_NAME`, `LATENCY_SOURCE_URL`, `TRUST_PROXY`, `LOGIN_MAX_ATTEMPTS`, `DB_MIGRATE`, `DB_SEED`, `REDIS_URL`, `API_BASE_URL`, `API_KEY`, `PORT`, `NODE_ENV`, `JWT_SECRET`, `HISTORY_APP`, `HISTORY_APP_STATION_HISTORY_PATH`, `HISTORY_APP_FORWARD`, `SLMON_URL`, `SIGNAL_UPSTREAM_URL`, `SIGNAL_UPSTREAM_TOKEN`, `HISTORY_APP_TIMEOUT_MS`, `UPSTREAM_BACKUP` (`true`/`false`), `UPSTREAM_BACKUP_WINDOW` (`23:00-08:00`), `UPSTREAM_BACKUP_TZ`, `UPSTREAM_BACKUP_KEEP_DAYS`, `UPSTREAM_BACKUP_LOOKBACK_DAYS`, `UPSTREAM_BACKUP_RETRY_SECONDS`, `UPSTREAM_BACKUP_DIR`, `UPSTREAM_BACKUP_WARMUP_AT` (`22:30`), `UPSTREAM_BACKUP_WARMUP_CONCURRENCY` |
| `client/.env` | `VITE_SERVER_BASE_URL`, `VITE_INVENTARIS_ALAT_URL`, `VITE_WAVEFORM_VIEWER_URL`; dev server and build only (read by `vite.config.ts`, no `VITE_` prefix, never sent to the browser): `DEV_API_PROXY_TARGET`, `DEV_SERVER_PORT`, `DEV_SERVER_HOST`, `DEV_WATCH_POLLING`, `DEV_WATCH_INTERVAL`, `STATION_SIDEBAR_PATH` |
| `history_app/.env` | `SQLALCHEMY_DATABASE_URL`, `INV_URL`, `LOG_FILE_PATH`, optional `INV_TIMEOUT`, `INV_RETRIES`, `INV_RETRY_DELAY`, plus the filler script URLs and the script settings `CRON_REQUEST_TIMEOUT` (300 s), `CRON_STATION_STATUSES` (`aktif`; `all` for every station) |
| `privat_dashboard/adminpanel/.env` | `DEBUG`, `SECRET_KEY`, `DATABASE_URL`, `ALLOWED_HOSTS` |

Local `HISTORY_APP` and `HISTORY_APP_FORWARD` are `http://localhost:8000`, and
`HISTORY_APP_STATION_HISTORY_PATH` is `stasiun_history`. `server/.env.example` omits those two
path keys and `JWT_SECRET`; history update endpoints throw if the paths are unset. Vite warns that
`NODE_ENV=production` in `client/.env` is unsupported.

## Server architecture

`server.js` loads `app.js`.

| Folder | Holds |
|---|---|
| `routes/` | URL to handler wiring only (small proxy routes keep their few lines of logic) |
| `controllers/` | Request validation and responses |
| `services/` | Logic without Express: station reads, upstream calls, CSV import, availability and latency rules, reference lookup, document storage |
| `models/` | Sequelize models and relations; import from `models/index.js` |
| `migrations/`, `database/`, `seeders/data/` | Schema changes, migrator, seeder, schema check |
| `middlewares/` | `auth.js`, `uploads.js` (all multer setup) |
| `config/` | `env.js` (shared settings), `database.js` (Sequelize), `redisClient.js` |
| `utils/` | `sensorLabel.js` (seismometer label: the saved "Maker model", for older rows maker + model from `paz.name`), `cacheHelper.js`, `response.js`, `dates.js`, `logger.js`, `pathHelper.js`, `validators.js` |
| `tests/` | `unit`, `database`, `integration`, `security`, `performance`, `helpers` |

Sequelize ORM; the application has no hand written SQL.

Rules for new code:

- Failure responses go through `sendFailure(res, status, message, extra)`.
- Cache with `cached(key, ttl, fetcher)`; use `readCache`/`writeCache` only when the response
  differs between hit and miss.
- Call the upstream API through `apiGet` / `apiGetJson`.
- Add shared settings to `config/env.js` instead of reading `process.env` in several places.
- A router whose parameters reach an upstream URL must call `validateUpstreamParams(router)`;
  add new parameter names to `middlewares/validateParams.js` and encode segments with `toPath`.
- Check request values with `isScalar` before using them in `where`: an array becomes `IN (...)`.
- Never pass request property names as columns, or request values to `literal()` or
  `sequelize.query()`. Never call `sequelize.sync()`.
- Declare `DATETIME` columns written from text with `dateTimeText()` (`models/columns.js`);
  `DataTypes.DATE` stores a date without a time several hours late.
- A new column needs a migration and a model change; for `stasiun` also the column list in
  `services/stationQuery.service.js` and, if editable, `EDITABLE_COLUMNS`.
- A new route must be added to `tests/security/access.test.js`.
- Accept uploads by content (`utils/imageType.js`), never by client MIME type or file name.
- Comments marked `SECURITY` or `KNOWN BUG` are deliberate leftovers; IDs refer to
  `docs/security-performance-review.md`.

**Auth.** `POST /api/user/login` sets an 8h JWT in an httpOnly cookie `token`. The token names a
session stored (hashed) in `refresh_tokens`; `requireAuth` checks it on every request and reads the
account and role from the database, so logout, disabling, deleting and role changes apply at once.
Failed logins are limited (`middlewares/loginRateLimit.js`, in memory; set `TRUST_PROXY` correctly).
`helmet` sets security headers; pictures under `/uploads` and `/api/image/public` are cross-origin.
**Mount order in `app.js` is the access control**: everything mounted before
`app.use(requireAuth)` is anonymous, everything after needs the cookie (unknown paths also 401).

| Anonymous | Authenticated |
|---|---|
| `/api/user/{login,logout}` | `/api/qc/*` (detail, summary, site detail, PSD/signal images) |
| | `/api/account/me` (the user, role and permissions, read from the database now) |
| | `/api/stasiun/*` (read, update, CSV import, photos, documents) |
| `/api/stasiun/public[/sensor,/active,/recent-updates]` | `/api/station-history/*` |
| `/api/history/public`, `/api/qc/public/summary/:date`, `/api/image/public/*` | `/api/availability[/:code]` |
| `/api/availability/public`, `/api/latency/history/7days` | `/api/metadata/latency/:sta/:channel`, `/api/signal/*` |
| `/api/dashboard/slmon/laststatus`, `/uploads/*` | **Administrator only:** `/api/rabc/*` (roles and permissions, spelled `rabc`) and `/api/register/public/{register,registerBulk}` (path name is historical) |

`/api/history/public` returns every history row (about 13.7 MB).

**Permissions.** `requirePermissions(name, requireAll)` in `middlewares/auth.js` lets role names
`admin`/`superadmin`/`administrator` through, otherwise checks `role_permissions`. Every route that
changes data needs one: `station:update`, `station:import`, `station_photo:upload|delete`,
`station_document:upload|update|delete`, `station_history:update`. Reading needs only a login.
No role except the administrators has any by default; grant with `npm run role:permissions`.
`requireAdmin` guards registration and `/api/rabc`. Registration assigns role 2
(`config/roles.js`); use `npm run admin:create` for administrators. Administrator roles and role 2
cannot be deleted or renamed, nor can a role in use be deleted. On 2026-11-29 the local `user01`
is an administrator. Per-UPT station filtering does not exist.

**Caching.** Redis is optional; without it requests go upstream. All access goes through
`utils/cacheHelper.js`, except the TTL-aware logic in `fetchQCSummary`. The QC controller caches on
top of the service cache under different key names. TTLs: availability 30min, QC and
latency 1h, site detail 24h. Station edits do not invalidate keys.

**Upstream backup** (`services/upstreamBackup.js`, settings `UPSTREAM_BACKUP` in `config/env.js`,
on locally since 2026-12-31). QC summary, all-station and per-station availability and site detail
keep every good upstream answer for `KEEP_DAYS` in Redis (`backup:<kind>:<id>`, fast) and as a
file in `server/storage/upstream-backup/<kind>/` (`UPSTREAM_BACKUP_DIR`, git-ignored; survives
restarts; older files deleted on the next save, at most hourly). Nothing is kept in process
memory. A month range is about 2.7 MB per file. A copy is served
during `UPSTREAM_BACKUP_WINDOW` (the upstream API is off nightly, about 23:00-08:00 Jakarta) without
asking upstream, after an upstream failure (then upstream is left alone for `RETRY_SECONDS`), and
when upstream has no data for the day: for a recent date the earlier days are tried upstream
first (on 2026-12-31 upstream data ended at 2026-12-27). One-day requests fall back to the latest
day kept; month ranges only to a copy of the same range. Answers say which copy they are in
`X-Data-Source` (`live`/`cache`/`backup`), `X-Data-Reason`, `X-Data-Date`, `X-Data-Requested-Date`,
`X-Data-Saved-At`, `X-Data-Window` (exposed through CORS), and availability bodies also in
`data_source`. Tests pin `UPSTREAM_BACKUP=false`; `tests/integration/backup.test.js` covers it.
QC detail (`qc-detail/<station>:<date>`) and the two upstream 7-day endpoints (built day by day from
`qc-summary` and `qc-detail` copies) use `exact: true`: only a copy of that same station and day
stands in, never another day. PSD/signal images and metadata latency have no backup;
`/api/latency/history/7days` reads MySQL. Without any copy, a failing upstream answers as before
(500): the first request of an outage can wait for the upstream's own 60 s gateway timeout.

**Backup warm-up** (`services/backupWarmup.js`): the scheduler runs it daily at
`UPSTREAM_BACKUP_WARMUP_AT` (default `22:30`, comma separated, `off`), `npm run backup:warmup` once.
It fetches upstream directly (not the cache) and saves yesterday's and today's QC summary and
one-day availability, the Station Availability default range for today and tomorrow, and every
station's site detail (`UPSTREAM_BACKUP_WARMUP_CONCURRENCY`, 4 at a time; about 570 requests). It
stops after the first QC summary fails (not 404), and site detail after 10 failures in a row. The
kinds and ids must stay those of the controllers. Needs the scheduler running (PM2 `scheduler`).

The SLMON last status does not use Redis: `services/externalApi.js` keeps the last good copy in the
process. It is reused for 30s, and simultaneous visitors share one upstream request. When SLMON
fails, the old copy is served with status 200, `stale: true` and `age_seconds`; it is a 500 only if
there has never been a good copy. Never store a `stale` answer as new data (the latency scheduler
refuses it).

**Uploads.** Photos go to `public/uploads/`; paths are stored comma-separated in
`stasiun.photo_shelter`. Documents (10 MB, extension + MIME allowlist) go to `storage/documents/`
under UUID names with rows in `documents`. Follow `documents.controller.js` for new file code: it
confines paths to the storage root.

**Scheduler** (`scripts/scheduler.js`, separate PM2 app; not started by `npm run dev`). Runs both
tasks at boot and daily at 14:00 Asia/Jakarta:

- availability: stores yesterday's per-station mean in `availability` (ignores zero channels; the
  live `/api/availability` endpoint includes them, and reads the upstream API, not this table).
- latency: calls its own server (`LATENCY_SOURCE_URL`, default `localhost:5000`), appends to
  `latency_history` on every run including each restart.

It calls `process.exit(1)` after exhausted retries and PM2 has `autorestart: false`, so one bad
boot stops the cron until someone restarts it. `scripts/deleteHistoryLatency.js` is empty; there
is no retention.

**Logging.** Winston writes `../app.log` relative to cwd (repo root when run from `server/`).
Much code still uses `console.log`.

**Conventions.** ESM with `.js` import extensions. Newer endpoints return
`{ success, data, message }`; older ones (for example `GET /api/stasiun`) return raw arrays, so
check the caller before changing a shape. User-facing messages are mostly Indonesian.

**CSV import** splits on bare commas (quoted commas break it) and requires every header in
`expectedHeaders`, including `is_sample`. Unknown province, UPT and network names are fuzzy
matched, then auto-created.

## Client architecture

Entry is `main.tsx` -> `routes/index.tsx`. Pages are in `src/pages/`.

| Folder in `src/` | Holds |
|---|---|
| `components/` | Shared widgets (`DataTable`, `TableFilters`, `StationSelect`, ...) |
| `components/<page>/` | Parts, types and helpers of one page (`dashboard`, `station-map`, `station-quality`, `station-daily`, `station-detail`, `station-availability`) |
| `components/map/` | Leaflet pieces used by several pages |
| `hooks/` | `useStationCodes`, `useClickOutside` |
| `utilities/` | HTTP client and pure helpers |
| `types/` | Types shared across pages |

Reuse before writing new code: `downloadCsv`/`downloadUrl` (`utilities/download.ts`), `toCsv`,
`getPhotoArray`/`getPhotoUrl`, `findAvailabilityRange`, `getColumnVisibilityOptions`,
`triangleIcon` (`utilities/mapIcons.ts`), `OsmTileLayer`, `StationSelect`, `useStationCodes`,
`useClickOutside`, `MonthPicker`. Use `MonthPicker` instead of `<input type="month">`, which Firefox
shows as a plain text box. Station Availability defaults to last month through this month.

- Add routes in `routes/index.tsx`, inside `PersistentSidebarLayout`; the live sidebar is
  `components/sidebar.tsx` (lowercase). Pages wrap themselves in `MainLayout`.
- The sidebar itself is the shared package `packages/station-sidebar` (`@bmkg/station-sidebar`,
  see its README), also used by the waveform viewer. Both apps find it through `STATION_SIDEBAR_PATH`
  in their `.env` (a Vite alias, not an npm dependency); `tsconfig.app.json` `paths` holds a fixed
  path for the type check only, because tsc cannot read `.env`. Menu items:
  `packages/station-sidebar/src/menu.js`; look: its `station-sidebar.css`. `components/sidebar.tsx`
  only supplies routing, the open state and Logout. `vite.config.ts` dedupes React for it.
- Where QC and availability data came from: `readDataSource(response.headers)`
  (`utilities/dataSource.ts`) and `DataSourceBadge` (Fresh / Cache / Backup; with `detail` a backup
  explains itself in an amber note). Used on Dashboard, Station Quality and Station Availability.
  Station Quality also has `SummaryStatusNote` under its chart: the day and source of the QC
  results, or a red note when there are none (then every station shows "Mati" for lack of data).
- All HTTP goes through `utilities/AxiosServer.tsx` (`withCredentials`; a 401 logs out and
  redirects to `/login`). Use full `/api/...` paths.
- Base URL is empty in dev (Vite proxies `/api` to `localhost:5000`) and `VITE_SERVER_BASE_URL`
  in production. Photo URLs (`utilities/photos.ts`) use `VITE_SERVER_BASE_URL` in dev too
  (`/uploads` is not proxied).
- `store/useAuthStore.ts` (persisted as `auth-storage`) holds the user and `access` (role name,
  `isAdmin`, permissions), never the token. `ProtectedRoute` reloads `access` from
  `/api/account/me` on every page change, so role changes show without a new login. Show an editing
  control only when `usePermission('<permission>')` (`hooks/usePermission.ts`) allows it; until the
  answer arrives, or if it fails, none is shown. The header shows the signed-in user and role.
  This only hides controls: real enforcement is on the server.
- `/` (Dashboard) is outside `ProtectedRoute`, so it must call only anonymous endpoints, or
  visitors get bounced to login.
- State is mostly local `useState` plus `localStorage`/`sessionStorage` for filters.
  `@tanstack/react-query` is installed but unused.
- Tables use `@tanstack/react-table` via `DataTable` and `TableFilters`; maps use Leaflet; charts
  use both Recharts and Chart.js.
- Shared mappings: `utilities/siteQuality.ts`, `config/dropdownOptions.ts` (keep in step with DB values).
- Do not declare components inside another component (see the StationDaily bug below).

| Route | Page | Main data |
|---|---|---|
| `/` | Dashboard | anonymous endpoints: yesterday's QC and availability, stations, SLMON (polled every 30s, or 10s after a failure) |
| `/station-quality` | StationQuality | every station (`/api/stasiun/public`, Status filter and column; `aktif` and `nonaktif` ticked by default), QC summary, site detail (one request per station) |
| `/station-availability[/:stationCode]` | StationAvailability(Detail) | `/api/availability` (a 12-month range takes tens of seconds upstream) |
| `/station-map` | StationMap | stations with sensors, CSV template and import |
| `/station-map/:stationCode` | StationMapDetail | station, history, photos, documents; the Station Information popup edits every field except the code |
| `/station/:stationCode` | StationDetail | station list and `WebicorderSection` only (see below) |
| `/station-daily/:stationCode` | StationDaily | daily QC, PSD/signal images (fetched as blobs) |
| `/station-history/:stationCode` | StationHistory | history, PAZ, response plots, refresh |
| `/station-performance` | StationPerformance | station table with links to the detail page |
| `/performance-detail/:stationCode` | PerformanceDetail | static PNGs in `public/plot/` |
| `/waveform-viewer?mode=fdsn\|local` | WaveformViewer | micro frontend: the waveform viewer app (`VITE_WAVEFORM_VIEWER_URL`, with its base path) in an iframe; mode kept in step by `postMessage` (`config/microFrontends.ts`, viewer `src/microFrontend.js`) |

Unfinished or disabled features:

- StationDetail time-series charts are switched off at the client's request: they live in
  `components/station-detail/StationTimeSeries.tsx` (with `ChartSlide` and `LazyLatencyChart`)
  behind `SHOW_TIME_SERIES = false` in the page.
- `WebicorderSection` is a placeholder labelled "Dummy": `WAVEFORM_IMAGE_BASE_URL` is empty and the
  `/images/webicorder-sample*.png` files it falls back to are not in the repo, so every channel
  shows "not available".
- Location and shelter editing exist in `StationMapDetail`/`EditStationModal` but no button opens
  them.

**Colour bands** are defined once; do not repeat the numbers or colours in a page. Availability
(97+ / 90-97 / 50-89 / under 50, plus "No Data" on the Dashboard) is in `utilities/availability.ts`,
latency in `utilities/latency.ts`, Dashboard quality in `components/dashboard/qualityCategory.ts`,
and the palette in `utilities/statusColors.ts`. Latency "OFF" is 30 minutes or more on the Dashboard
and 1 day or more in `/api/latency/history/7days`. A negative latency (station clock ahead) has its
own purple band and is not OFF.

**Dashboard.** It lists `aktif` stations only.

- Latency is live and comes from SLMON; availability and quality are for yesterday and cover the
  seismometer only. A switch chooses whose latency is shown: seismometer (feed channels 1-3) or
  accelerometer (4-6).
- Clicking a pie slice or legend row filters the table. The CSV export has the rows listed.
- The last good SLMON answer is kept in memory and in `localStorage` (`utilities/slmonSnapshot.ts`).
  It is dimmed after 5 minutes and shown as unknown after 30. The page also reads `stale` and
  `age_seconds` from the answer; a server that does not send them is treated as fresh.
- The Communication column is parsed from `digitizer_komunikasi` (`utilities/communication.ts`).
- Accelerometer Status (shown by default, also in the CSV) is `accelerometer_status` from
  `/api/stasiun/public/sensor`: `active` while an in-use `stasiun_history` row has an acceleration input
  unit (`M/S**2`, any case or spelling, `isAccelerationUnit` in `stationQuery.service.js`), else
  `inactive`. It ignores the `stasiun.accelerometer` installed flag. Known metadata gaps: BBLSI's Titan
  channels say `m/s` (inactive), some `HN1/2/3` channels have no response or unit.
- `DataTable` goes back to page 1 whenever `data` changes. A table whose data is refreshed while it
  is read must pass `pageResetKey`, as the Dashboard does.

`public/plot/` holds about 4,100 tracked PNGs (~600 MB), copied into every build. `.gitignore`
ignores `**/public/**/*.png`, so new plots need `git add -f`.

## history_app

Run from its own directory. `main.py` mounts `routers/stasiun.py` and `routers/stasiun_history.py`
plus `/static`; health check is `/healthy` (its `Root error` log line is deliberate). ObsPy parsing
and plotting live in `core/save_to_db.py`. It has **no authentication**.

History refresh: client -> `PUT /api/station-history/station/:stasiunId` -> FastAPI
`PUT /stasiun_history/{code}` (204) -> metadata file from `INV_URL` -> one JPG response plot per channel in
`static/public/response/` -> upsert keyed on station, channel, location code, sensor, digitizer and
start date (rounded to the second as MySQL stores it), all in one transaction; the station's rows the
metadata no longer lists are removed. Metadata dates are UTC: the server formats them as
`...Z` in the query, the page shows them as UTC. An unreachable metadata server answers 502, an unknown station 400.
A stored `location_code` of NULL (rows from before migration 005) matches "" and is not a change.

**Recent updates** (Dashboard Metadata card) lists the 5 newest `stasiun.updated_at`. MySQL moves it only
when a `stasiun` value really changes; the station form always sets it. The history update sets it when
the metadata really changed: a row added or removed, or a different gain, input unit, end date, sampling
rate or PAZ (open or closed rows). Writing the same values again, a redrawn plot or a new `response_path`
(its name holds the channel's position in the file) do not count. `same_value` allows for the rounding of
the BIGINT gain and the 32-bit FLOAT sampling rate. Tests: `history_app/tests/test_endpoints.py` and
"recent updates" in `server/tests/integration/stations.test.js`.

`GET /api/station-history/:historyId/response` returns `HISTORY_APP_FORWARD` + `response_path`.

**Metadata downloads** (SC3ML and FDSNXML buttons under Equipment Details on `/station-map/:stationCode`):
client -> `GET /api/station-history/metadata/:code/{sc3ml|stationxml}` (login only) -> FastAPI
`GET /stasiun_metadata/{code}/{format}` (`routers/stasiun_metadata.py`) -> the station's file from `INV_URL`
in its own network. `sc3ml` is the file byte for byte; `stationxml` is converted by ObsPy (1-5 s; KAPI is
about 2.9 MB), or passed on if the source already is StationXML. history_app answers 404 unknown station,
400 no file (the server turns it into 404), 502 server down, not metadata, or no SC3ML. Nothing is stored.
Files are named `<net>.<code>.sc3ml.xml` / `.station.xml`.

**What it shares with the other apps** (tested together on 2026-12-03; problems H1-H12 are in
`docs/next-fixes.md`):

| `history_app` writes | Trigger | Read by |
|---|---|---|
| `stasiun_history` rows | Update button on Station History, or `station_history_filler.py` | Station History page, station detail, seismometer and accelerometer columns |
| `static/public/response/*.jpg` | same | "View Image", through `HISTORY_APP_FORWARD` (must be reachable by the browser) |
| `stasiun.accelerometer` | `station_update_accelero.py` | Accelerometer status, filters |
| `stasiun.lintang/bujur/elevasi` | `station_location_correction.py` | All station maps except the Dashboard map (SLMON) |
| `stasiun.digitizer_komunikasi` | `update_slmon_digitizer.py` | Digi/Comm column |

The last three overwrite what users enter on the Station Information form. The scripts list stations
through the anonymous `GET /api/stasiun/public` (`GET_STATIONS_PATH`). They share
`cron_helpers.py`, check every answer and exit with status 1 when anything failed. The SLMON script
also saves sensor names into `stasiun.sensor_broadband`/`sensor_accelerometer`.
**Stop `history_app` before any schema change** (H1). All schema changes belong in
`server/migrations`; `history_app` and Django only mirror the tables.

- **Data-loss trap:** if `INV_URL` differs from the row in `metadata_XML_path`, the next history
  PUT **deletes all `stasiun_history` rows for every station** and all response images. Check that
  they match before triggering an update, especially after switching databases.
- **Metadata source: `INV_URL`** (2026-12-08, owner's choice), the per-station SeisComP XML files
  `http://202.90.198.40/sismon-seismic/inventory/IA.{station_code}.xml`. The code reads its
  `IA.{station_code}` part as the station's own network (II KAPI -> `II.KAPI.xml`) without changing the
  setting. The server answers an unknown station with a redirect to its dashboard, so redirects are not
  followed and mean "no such station" (400); a page that is not metadata answers 502. `INV_TIMEOUT`
  (30 s), `INV_RETRIES` (1), `INV_RETRY_DELAY` (5 s). The existing history was built from these files:
  updating AAI, BATI and LUJI on a copy gave exactly the stored rows (BATI's duplicates removed).
  The FDSN client (`FDSN_URL`, geof.bmkg.go.id, down with HTTP 523 since 2026-11) was removed.
- The total gain is the overall sensitivity stated in the metadata; the product of the stage gains is
  only the fallback (ObsPy counts the datalogger gain twice in KAPI's file, 3e15 instead of 1.8e9).
  `sensor_name`/`digitizer_name` are "Maker model" from the metadata (`Nanometrics Trillium 120 Horizon`,
  `Nanometrics Centaur`; model, else type), "" when unknown ("Unavailable", only SeisComP ids). Rows saved
  before 2026-12-10 hold the maker only or an id (`Sensor/2020...`) until their next update, which replaces
  them (the names are part of the row key). The response name is only a template (LUJI's STS-2.5 uses the
  STS3 response), so the server labels with the saved name. Image file names keep letters and digits only;
  images no row uses any more are deleted after each update.
- An instrument is in use while its end date is empty or in the future (planned removal): history_app
  sets `status` that way, and the server computes `status` and the sensor columns from `end_date`.
  The `INV_URL` renewal and the missing login are kept by the owner's choice (2026-12-07).
- `instrument_meta` returns positional lists; callers index them (`i[1]` channel, `i[8]` active,
  `i[15]` location code).
  It plots with ObsPy's own `Response.plot`; the `Custome_Response` subclass is unused.
- A channel without response stages is saved without gain or plot. Coordinates the metadata leaves
  out keep their stored values.
- Endpoints are plain `def` so they run in worker threads: they wait on the metadata server and the database, and as
  `async def` they froze the worker and could deadlock with a schema change (H1). Each ends its read
  transaction before fetching metadata. Keep it that way. Matplotlib uses `Agg`; plots run under
  `PLOT_LOCK` because pyplot is not thread safe.
- `ignore/` and `test/` are untracked scratch areas.

## Database

MySQL 8, `utf8mb4_0900_ai_ci`, strict mode. **`server/migrations/*.js` (Umzug) owns the schema**;
`server/models/` describes it for the application. SQLAlchemy (`history_app/models/models.py`) and
Django (`db_manager/models.py`, `managed = False`) mirror it by hand and have drifted; update them
when a column changes. See `server/DATABASE.md`.

Tables: `provinsi`, `upt`, `jaringan`, `stasiun`, `stasiun_history` (active when `end_date` is
null or in the future), `availability`, `latency_history`, `metadata_XML_path`, `documents`, `roles`,
`permissions`, `role_permissions`, `users` (bcrypt), `refresh_tokens` (login sessions), `migrations`,
`seeders`, plus Django's `auth_*`/`django_*`.

Snapshot of `station_quality_control_25_06_2026` (recheck before relying on it): 567 stations (546
`aktif`, 11 `nonaktif`, 10 `dismantled`), about 9,300 history rows, 124,000 availability rows to
2026-06-23, 137,000 latency rows to 2026-06-24, one user, no `role_permissions`. 14 stations lack a
network group or UPT. `digitizer_komunikasi` holds free-text equipment names.

**The local database is fully migrated** (001-006 in `SequelizeMeta`, checked 2026-12-08): it has
`documents`, `stasiun_history.location_code` and `stasiun.sensor_broadband`/`sensor_accelerometer`.
The old `migrations` and `seeders` tables are unused.

Other dated copies on this machine (`..._22_06_2026`, `..._30_03_2026`) are not in use.
`stas_dummy` belongs to the tests.

Known schema issues:

- Databases from the old SQL files have two foreign keys on `stasiun_history.stasiun_id`
  (`SET NULL` and `CASCADE`). New databases have only `CASCADE`.
- `availability` has no unique key on station and date.
- Station coordinates are `float`; the old, never applied file 011 (`DECIMAL`) was not ported.
- Table `metadata_XML_path` is mixed case; Django maps `metadata_xml_path`. This works on Windows
  and fails on Linux MySQL.

The owner has said the databases are backed up and may be used. Restore what tests change, and
confirm before schema changes or bulk deletes.

## Docker caveats (from reading the config; not run)

- `server-app` mounts `./server` at `/app`, but the image runs from `/usr/src/app`: code edits need
  a rebuild, and `public/uploads` and `storage/documents` are not persisted.
- No `.dockerignore` anywhere, so `.env` files and host `node_modules` are copied into images.
- In the `client` container the Vite proxy target `localhost:5000` is the container itself.
- `history_app` source is mounted read-only; `LOG_FILE_PATH` must be writable, and the DB URL must
  use host `db`.
- PM2 `watch: true` covers the server directory, so uploads will likely restart `web-server`.
- The `client` image is built from `./client` only, so `npm install` cannot reach
  `../packages/station-sidebar` and fails. Build it from the repo root (and copy `packages/`) first.

Production is served behind a path prefix (see the URL in `history_app/get_history_response.py`);
CORS origins are listed in `server/app.js`.

## Known bugs

Reproduced on 2026-11-28:

- Document endpoints return 500 on a database without the `documents` table (run `npm run migrate`).
- Local database: station coordinates are `float`, so about six digits survive (128.1943 reads as
  128.194). Databases built by the `ddbbab3` startup command use `DECIMAL(10,7)` and answer strings.
- The downloadable CSV template cannot be imported as is: its sample row has quoted commas, and the
  column count is checked before the `is_sample` skip.
- `/api/qc/site/detail/:code` returns 500 when upstream answers 404 (no site detail; 12 stations).
- Uploading a file with a non-image MIME type as a photo returns 500 instead of 400.
- StationDaily fetches each signal and PSD image many times (22 each in dev) because
  `ChartGridSection` and `ImagePanel` are declared inside the component and remount on each render.
- StationPerformance requests site detail for every station and never displays it.

Found by reading the code:

- The seismometer is taken from active `SHZ`/`BHZ` rows only, so `HHZ`-only stations show none. All
  sensor data problems are listed in `docs/next-fixes.md` (D2-D8).
- `FieldGuidelines` says unknown names make CSV import fail, while the server auto-creates them.
- The shelter edit form (currently unreachable) offers only `installed`/`not_installed` for
  `digitizer_komunikasi`. Fix before exposing it.
- StationAvailability counts stations with no data as "Buruk" (under 50%) in the monthly chart.
- Dashboard fetches 7-day latency history and never renders it.
- `/placeholder-image.png`, the photo error fallback, does not exist. `ImageLoader` in StationDaily
  never revokes its object URLs.

## Security gaps (open; fix rather than copy)

**The ordered list of open work is `docs/next-fixes.md`.** Findings and measurements are in
`docs/security-performance-review.md` (IDs S1-S15, P1-P10, C1-C11).

Fixed, do not regress: S1 anonymous registration and open role management, S2 SQL injection in
station update, S3 path traversal in photo delete, S4 forged upstream requests, S5 executable
uploads, S6 missing permission checks, S7 session revocation and login limit, S12 security headers,
S15 deletable administrator role.

**Leaked credential:** `history_app/Cek_Stat_Metadata.ipynb` and
`privat_dashboard/Cek_Stat_Metadata.ipynb` commit a BMKG FDSN username and password. Do not copy
it. It needs rotating, since removing the lines leaves it in git history.

Open:

- S7 (rest): minimum password length 4; `JWT_SECRET` fallback; cookie `secure: false`.
- S8: besides the credential above, an upstream token is committed in `client/.env.example`,
  `server/.env.example` (`API_KEY`) and `docker-compose.yml`, and remains in git history. The server
  code no longer contains it. `SIGNAL_UPSTREAM_*` currently repeat `API_BASE_URL` and `API_KEY`.
- A deployment must define `SLMON_URL`, `SIGNAL_UPSTREAM_URL` and `SIGNAL_UPSTREAM_TOKEN`. Without
  them the server starts with a warning, and the dashboard map or `/api/signal` fails.
- S9: `history_app` is unauthenticated and Docker publishes its port.
- S10: vulnerable dependencies in `client/` (`npm audit`; `server/` was clean on 2026-11-29).
- S11, S12: anonymous cache control and heavy endpoints; station IPs and database error text.
- S14: the client container runs the development server.
- S13: CSV formula injection in client exports.

## Dead code

Ignore and do not edit: `server/scripts/deleteHistoryLatency.js` (empty), `abc.py`,
`fork test`, root `package.json`. The old copies in `client/` and `server/` were removed in the
refactors.

## Git

`master` is the main branch; feature branches have been merged through `development`.
