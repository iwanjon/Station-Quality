# Station Quality API Server

This Express 5 service connects the React dashboard to MySQL and upstream station-monitoring feeds. It serves station and quality data, authenticates dashboard users, checks permissions for edits, and manages uploads. It calls the [history app](../history_app/README.md) for station history refreshes and instrument response images.

## Local setup

Use Node.js 22.12 or later and MySQL 8. Redis is optional and provides caching. From `server/`:

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Set `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASS`, and `MYSQL_NAME` for your database. Set a private `JWT_SECRET` for dashboard sessions. The [environment example](.env.example) lists the remaining settings.

For a **new, empty database**, create it in MySQL, then run:

```powershell
$env:DB_MIGRATE = 'true'
$env:DB_SEED = 'true'
npm run db:setup
```

For an **existing database**, follow the [database guide](DATABASE.md) before applying migrations. The server manages migrations for the shared schema. Follow the [version-specific upgrade guide](../docs/upgrade-from-ddbbab3.md) when upgrading from that revision.

Start the API:

```powershell
npm run dev
```

The default port is 5000. Use `npm start` to run without the source watcher. To create a new dashboard administrator, set `ADMIN_PASSWORD` in the shell, then run `npm run admin:create -- USERNAME EMAIL` with the desired username and email. Use `npm run role:permissions` to grant individual permissions to roles, for example `npm run role:permissions -- staff grant station:import`. Django admin accounts are managed separately.

## Workflow settings

| Settings | Purpose |
| --- | --- |
| `HISTORY_APP`, `HISTORY_APP_STATION_HISTORY_PATH`, `HISTORY_APP_FORWARD` | Internal history service base URL, history endpoint path, and base URL for fetching response images. |
| `API_BASE_URL`, `API_KEY` | Upstream QC and related station data. |
| `SLMON_URL` | Live station latency and status feed. |
| `SIGNAL_UPSTREAM_URL`, `SIGNAL_UPSTREAM_TOKEN` | Waveform and signal data source. |
| `REDIS_URL` | Optional cache connection. |

For a history service running locally on port 8000, set these values in the server's `.env`:

```dotenv
HISTORY_APP=http://127.0.0.1:8000
HISTORY_APP_STATION_HISTORY_PATH=stasiun_history
HISTORY_APP_FORWARD=http://127.0.0.1:8000
```

The scheduler runs separately with `node scripts/scheduler.js`. It saves daily availability and latency snapshots immediately on startup and at **14:00 Asia/Jakarta** each day. Configure the upstream sources and database before starting it.

## Tests

Run `npm run test:unit` for checks that do not require MySQL. The database and API suites reset a dedicated test database, so configure it first using [TESTING.md](TESTING.md). That guide also covers integration, access-control, and performance checks.

## Where to make changes

| Path | Responsibility |
| --- | --- |
| [app.js](app.js) and [routes](routes) | Express setup and endpoint registration |
| [controllers](controllers), [services](services), and [middlewares](middlewares) | Request handling, business rules, and access checks |
| [models](models), [migrations](migrations), and [seeders](seeders) | Shared MySQL schema and initial data |
| [scripts](scripts) | Scheduler, migration commands, and account administration |
| [tests](tests) | Automated tests |
