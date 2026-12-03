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
| 1 | S9 | `history_app` accepts changes from anyone who can reach port 8000 | Do not publish the port; require a shared secret header sent by the server | `history_app/main.py`, `docker-compose.yml`, `server/controllers/stasiunHistory.controller.js` | Medium |
| 2 | Data loss | If `INV_URL` differs from the stored path, a history update deletes **all** history rows before fetching new data. Safe today: they match | Fetch first, replace only the requested station, never delete everything | `history_app/routers/stasiun_history.py` | Medium |
| 3 | History update | The live BMKG service call fails (HTTP 523 when last tried) and its address is hardcoded | Read the address from settings, use https, return a clear error | `history_app/core/save_to_db.py` | Small to medium |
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
