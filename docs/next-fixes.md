# What to fix next

Status on 2026-11-29. Work from the top down. IDs point to the details in
[security-performance-review.md](security-performance-review.md). Check an item off here when it is
fixed and deployed.

**Internal document:** it describes open weaknesses. Do not publish it.

## Fixed in the code

These work on the branch `feature/server-orm` and protect nothing until deployed.

| ID | What |
|---|---|
| S1 to S5 | Open admin registration, SQL injection, file deletion, forged upstream requests, executable uploads |
| S6 | CSV import, photo and document changes need a permission |
| S7 (part) | Logout and account removal end sessions; failed logins are limited |
| S12 (part) | Security headers; `X-Powered-By` removed |
| S15 | The administrator role and roles in use cannot be deleted; built-in roles cannot be renamed |
| S10 (server) | Server packages have no known vulnerabilities |
| Bugs | Dashboard seismometer column; station history by id; removing a permission from a role; `documents` table (migration); saving the station form for a station without network type or UPT |

## 0. Do now (no coding)

- [ ] **Change the BMKG FDSN password and the QC API token.** Both are in git history. (S8)
- [ ] **Deploy the fixes above**, in this order:
  1. Back up the database.
  2. In `server/`: `npm install`, then `DB_MIGRATE=true` and `npm run migrate`, `npm run db:check`.
  3. Set `JWT_SECRET` to a random value of 32 or more characters.
  4. Set `TRUST_PROXY=1` if one reverse proxy is in front of the server, `0` if clients connect
     directly. A wrong value weakens the login limit or makes all users share one.
  5. Check that `SLMON_URL`, `SIGNAL_UPSTREAM_URL` and `SIGNAL_UPSTREAM_TOKEN` are set.
  6. Restart. **Everyone has to log in again.**
- [ ] **Decide what staff may do.** They can no longer import stations or change photos and
  documents until granted. Administrators can do everything.

  ```bash
  npm run role:permissions -- staff                # list, marked if granted
  npm run role:permissions -- staff grant station:import station_photo:upload station_document:upload
  ```

  | Permission | Allows |
  |---|---|
  | `station:update` | edit station information |
  | `station:import` | CSV import |
  | `station_photo:upload`, `station_photo:delete` | site photos |
  | `station_document:upload`, `station_document:update`, `station_document:delete` | documents |
  | `station_history:update` | refresh instrument history |

## 1. High priority

| # | ID | Problem | How to fix | Where | Effort |
|---|---|---|---|---|---|
| 1 | S9 | `history_app` accepts changes from anyone who can reach port 8000. **By design** (owner, 2026-12-07): kept as it is. Keep the port and `/api/history/` unreachable from outside | Do not publish the port; require a shared secret header sent by the server | `history_app/main.py`, `docker-compose.yml`, `server/controllers/stasiunHistory.controller.js` | Medium |
| 2 | Data loss | If `INV_URL` differs from the stored path, a history update deletes **all** history rows before fetching new data. Safe today: they match. **By design** (owner, 2026-12-07): kept as it is. | Fetch first, replace only the requested station, never delete everything | `history_app/routers/stasiun_history.py` | Medium |
| 3 | History update | **Fixed on branch `fix/history-app` (2026-12-08):** the public FDSN service (geof.bmkg.go.id) answered HTTP 523, so the updates read the per-station XML files from `INV_URL` again, as the original code did (the stored history came from them). Network taken from the station; retries `INV_RETRIES`; an outage answers 502 | Done | `history_app/core/save_to_db.py` | Small to medium |
| 4 | S7 | Passwords travel over plain HTTP | Serve through HTTPS, then set the cookie `secure` | proxy; `server/controllers/auth.controller.js` | Medium |
| 5 | S7 | A missing `JWT_SECRET` falls back to a public value | Refuse to start without it | `server/config/env.js` | Small |
| 6 | S7 | Passwords of four characters are accepted | Require at least 8 | `server/utils/validators.js` | Small |
| 7 | S14 | The client container runs the development server; images also copy `.env` files | Build with `npm run build`, serve `dist/`; add `.dockerignore` files | `client/Dockerfile`, `server/`, `history_app/` | Small |
| 8 | S10 | Client packages: 12 vulnerabilities in production packages (9 high), 32 with development tools | `npm audit fix` on a branch, then check the pages | `client/` | Small to medium |

## 2. Medium priority

| # | ID | Problem | How to fix | Effort |
|---|---|---|---|---|
| 9 | S12 | Database error text is returned to users (about 23 places) | Log it, answer with a general message | Small |
| 10 | S12 | The public SLMON feed includes station IP addresses | Remove them for anonymous callers | Small |
| 11 | S11 | Anonymous callers can set the cache lifetime and start heavy requests | Ignore `ttl` on the public route; add a request limit | Small |
| 12 | Permissions | The client shows import, upload and delete buttons to users who may not use them, and there is no screen to manage roles | Send the user's permissions at login and hide the buttons | Medium |
| 13 | Data | Coordinates keep about six digits: longitude 128.1943 is read back as 128.194, so finer edits are lost. This is the local database; ones built by the old startup command already use `DECIMAL` | New migration changing the columns to `DECIMAL(10,7)`, with the server still answering numbers | Medium |
| 14 | Bug | The downloadable CSV template cannot be imported | Parse quoted commas; skip sample rows before counting columns | Small |
| 15 | Bug | Stations with no data are counted as "Buruk" in the availability chart | Add a "No data" group | Small |
| 16 | Sensors | Accelerometer, seismometer and history data problems | See [Sensor data](#sensor-data) | |
| 17 | Bug | Site detail answers 500 when upstream has none; a non-image photo upload answers 500 | Answer 404 and 400 | Small |

## Sensor data

Noted on 2026-11-29, to fix later. Counts are for the 546 active stations on that day. The
Seismometer column now shows "name - model" from the active `SHZ` or `BHZ` channel (490 stations);
everything below except D1 is open.

| # | Problem | How to fix | Effort |
|---|---|---|---|
| D1 | Fixed in the code on `feature/dashboard-health-table`, not deployed: the Dashboard **Accelerometer** column showed the installed flag, not the sensor | The column was removed; the Dashboard shows the accelerometer's latency instead | Done |
| D2 | Accelerometer names on the Station Map can be internal IDs (`Sensor/2018...`, 43 stations) | Use `sensorLabel.js` for the accelerometer too | Small |
| D3 | `HHZ` is ignored: CASI, KDI, KSI, MBJI, MMSI, PPJI, SASI, SSSI and TPI show `-`. KAPI has no history at all | Add `hhz` in `activeSeismometers` (`server/services/stationQuery.service.js`) | Small |
| D4 | 46 seismometers show `Unknown` (for example BATI, SIJI, JAY, LEM): the stored data names no instrument, and the samples checked on the inventory server say `Unavailable` | Correct the metadata at its source, then reload the history | Depends on the data |
| D5 | Models are read from response names, so spelling varies (`CMG3T`, `CMG-3T`) and `VBB` (a sensor type) appears as a name | Have `history_app` save `manufacturer` and `model` in a new column (migration) | Medium |
| D6 | Some stations have more than one active sensor name (7 for seismometers, 10 for accelerometers); one is shown | Check the metadata and close old rows | Small to medium |
| D7 | MMSI is flagged `installed` but has no active `HNZ` channel | Check the station | Small |
| D8 | History was last loaded on 2026-06-25. Updating uses the BMKG service, which fails, while the inventory server in `history_app` `INV_URL` answered on 2026-11-29 with SeisComP XML | Make `history_app` read the inventory server (see item 3, and item 2 before running any update) | Medium |

## history_app

Found on 2026-12-03 by running the real server and a copy of `history_app` against `stas_dummy`, with
a stand-in for the BMKG service. All reproduced unless marked. Items 1 to 3 above belong here too.

**Fixed on branch `fix/history-app` (2026-12-07), not yet deployed:** H1, H2, H3, H5, H6, H8, H9,
H11, H12, H13 and the cron script items C1 to C8 below. Tests: `history_app/tests` (25, pytest, SQLite, a
fake BMKG and a fake server) and server tests; also checked end to end on MySQL (no deadlock in 80
tries, against a freeze within 4).

To deploy, in this order: stop `history_app` and its cron jobs, back up, run the server migrations
(`005` adds `stasiun_history.location_code`, `006` adds `stasiun.sensor_broadband` and
`sensor_accelerometer`), update `history_app`, start it. The new code needs these columns. Each
station's next successful update then replaces its rows: old rows have no location code, and
duplicates (H2) disappear. Until BMKG answers, nothing changes.

All schema changes live in `server/migrations`; the stale `alembic/` and `sqldataseeder.sql` were
removed from `history_app` (2026-12-07).

Cron scripts:

| # | Problem | State |
|---|---|---|
| C1 | Answers were not checked; failures looked like success | **Fixed:** every answer is checked, failures are listed in a summary, and the script exits with status 1 |
| C2 | Errors were logged as `None` (`log.error(traceback.print_exc())`) | **Fixed:** the error and traceback are logged |
| C3 | `.env.example` named `/api/stasiun`, which needs a login | **Fixed:** `/api/stasiun/public` |
| C4 | `update_slmon_digitizer.py` dropped the sensor names it read | **Fixed:** saved in `stasiun.sensor_broadband` and `sensor_accelerometer` (migration 006), answered with the station list; not shown in the client yet, not editable |
| C5 | `station_quality_filler.py` fell back to a made-up address | **Fixed:** it stops with an error when `STASIUN_QUALITY_FILLER_URL` is unset |
| C6 | Express waited for `history_app` without a time limit | **Fixed:** `HISTORY_APP_TIMEOUT_MS` (default 120 s), then 504; a `history_app` failure answers 502 with its reason |
| C7 | No time limit on the scripts' own requests, so runs can pile up | **Fixed:** `CRON_REQUEST_TIMEOUT` (default 300 s) per request; a timed-out station counts as failed and the run goes on |
| C8 | Dismantled and inactive stations are processed too | **Fixed:** `CRON_STATION_STATUSES` (default `aktif`; `aktif,nonaktif` or `all`), applied before `RANGE` |

| # | Problem | How to fix | Effort |
|---|---|---|---|
| H1 | **Fixed.** **Freezes.** Endpoints are `async def` but wait for BMKG and the database, so one slow call stops the whole worker, `/healthy` included. A schema change on `stasiun` during updates deadlocks: the worker waits for the `ALTER`, the `ALTER` for that worker's open transaction. This matches the production freeze of 2026-11-30 | Use `def` instead of `async def` (tested: no deadlock in 80 tries, against a freeze within 4). Add a lock around plotting (pyplot is not thread safe), a timeout for BMKG, and end the transaction before calling it | Small |
| H2 | **Fixed.** **Duplicate rows on every update** when a channel's start date has a fraction between .050 and .499 s: the lookup rounds up, MySQL rounds down. BATI and SIJI gained a set four times a day, 1,809 extra rows (20% of the table) by 2026-06-25 | Use the same rounding for lookup and saving; then delete the duplicates and add a unique key | Small |
| H3 | **Fixed** (rows the metadata no longer lists are removed). Rows are never closed. If BMKG corrects a sensor name or removes a channel, the old row stays "In Use" | In one transaction, close or remove the station's rows that are no longer in the metadata | Medium |
| H4 | The cron scripts overwrite edits made on the Station Information form: accelerometer flag and coordinates (from BMKG), digitizer (from the SLMON file) | Decide who owns each field; make it read-only in the form or stop updating it | Decision |
| H13 | **Fixed** (empty or future end date means in use, in history_app and the server). A future end date (FDSN sometimes writes 2599 for "open") marks the row inactive, and the server's "no end date" rule misses it. None in the data today | Treat end dates after now as open | Small |
| H5 | **Fixed.** Location update answers 500 **after saving** for 15 stations (all `dismantled`, plus values such as `borehole`, `P8` or empty) | Remove the response model or accept these values | Small |
| H6 | **Fixed.** One channel without a response makes the whole station fail, and nothing is saved | Skip that channel | Small |
| H7 | **By design** (owner, 2026-12-07): kept as it is. With a changed `INV_URL`, all response images are deleted even if BMKG is down. With BMKG up, one station's update also deletes every other station's history (item 2) | See item 2 | Medium |
| H8 | **Fixed** (migration 005). Two sensors on the same channel, start date and equipment (location codes 00 and 10) become one row | Store the location code (migration) | Medium |
| H9 | **Fixed** (the API answers UTC, the page shows UTC). `start_date` and `end_date` are UTC, but the server reads them as server local time: `2020-01-01 00:00` is answered as `2019-12-31T17:00Z`. The page looks right only in WIB; in WITA and WIT it is 1 to 2 hours off | Read these two columns as UTC and label them UTC in the client | Small |
| H10 | `--config` does not override `.env`: with `RANGE` in both, every cron job updates the `.env` range | `load_dotenv(..., override=True)` | Small |
| H11 | **Fixed** (message above the table, with the reason). A failed update replaces the whole Station History page with one error line, and the cause (BMKG down) is not shown. The server waits without a timeout (read in the code) | Keep the table and show the message above it; answer 502 or 504 | Small |
| H12 | **Fixed.** Network `IA` is hardcoded; the one `II` station (KAPI) has no history (read in the code) | Use the station's `net` | Small |

## 3. Performance

| # | ID | Problem | How to fix | Effort |
|---|---|---|---|---|
| 18 | C4 | The daily page loads every image about 22 times in development | Move `ImagePanel` and `ChartGridSection` out of `StationDaily` | Small |
| 19 | C3, C7 | One request per station on two pages; the dashboard loads data it never shows | Remove the unused calls | Small |
| 20 | P1 | Large answers are not compressed (8 to 35 times smaller if they were) | `compression` middleware or the proxy | Small |
| 21 | P3 | Most upstream calls have no timeout | One shared axios instance with a timeout | Small |
| 22 | C5 | Dropdowns download every station record | Use `/api/stasiun/codes` | Small |
| 23 | C2 | 607 MB of plot images are copied into every build | Serve them from the server or object storage | Medium |
| 24 | C6 | All pages load at once; two chart libraries | Load pages when opened; keep one library | Medium |
| 25 | P4 | Without Redis nothing is cached | Run Redis | Small |
| 26 | P2, P5 | Availability and history answers carry data the client does not use | Trim the responses | Medium |

## 4. Low priority and housekeeping

- S13: CSV exports allow spreadsheet formulas (`client/src/utilities/csv.ts`).
- Login limit counters are in memory. With more than one server process, store them in Redis.
- The client has a missing placeholder image, never frees image memory, and its import help text
  says unknown names fail although they are created.
- Client: no tests; `npm run lint` reports 34 errors.
- No CI: see the example in `server/TESTING.md`.
- The Vite proxy stalls on large responses on the development PC (workaround in `CLAUDE.md`).

## How to work on an item

1. Make a branch.
2. If a `todo` test exists (`server/tests/security/known-gaps.test.js`), it describes the wanted
   behaviour. Otherwise write a failing test first (`server/TESTING.md`).
3. Fix, move the test next to its feature, remove `todo`.
4. `npm run test:all`.
5. Update this page.
