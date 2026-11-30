# Security and performance review: `server` and `client`

**For the order of the remaining work, read [next-fixes.md](next-fixes.md).**

Date: 2026-11-28. **Internal document.** It describes open vulnerabilities, so do not push it to a
public repository before the critical items are fixed.

## How the findings were obtained

| Label | Meaning |
|---|---|
| **Reproduced** | Triggered against a copy of the server with a throwaway database and a fake upstream. No real data or service was touched. |
| **Measured** | Timed or sized against the local development server, real database and real upstream, read-only. |
| **Code** | Found by reading the code; not triggered. |
| **Audit** | Reported by `npm audit --omit=dev`; reachability in this app was not tested. |

**S1 to S5 are fixed** (2026-11-28); everything else is open. The fixes protect nothing until they
are deployed. Code comments reference the IDs below.

The client was later refactored without changing behaviour, so every client finding below is still
open.

**Update 2026-11-29.** The server now uses the Sequelize ORM and has a test suite. S10 is fixed for
the server (`npm audit` reports nothing; the client is unchanged), P6 is fixed (index and range
condition) and P9 is mostly fixed (the import check and the availability task use one query). File
names below that mention `queries/` or SQL describe the code before this change. Open findings are
written as `todo` tests in `server/tests/security/known-gaps.test.js`.

**Second update 2026-11-29.** S6 and S15 are fixed, and parts of S7 and S12 (marked below).
The descriptions show how each worked before the fix.

## Summary

| ID | Severity | Finding | Evidence | Status |
|---|---|---|---|---|
| S1 | Critical | An anonymous visitor can become administrator | Reproduced | **Fixed** |
| S2 | Critical | SQL injection in station update; password hashes can be read | Reproduced | **Fixed** |
| S3 | Critical | Photo delete removes arbitrary files on the server | Reproduced | **Fixed** |
| S4 | Critical | Anonymous requests can reach any upstream API path with the service token | Reproduced | **Fixed** |
| S5 | High | Uploaded HTML is served and runs on the API origin | Reproduced | **Fixed** |
| S6 | High | Some write routes have no permission check | Reproduced | **Fixed** |
| S7 | High | Weak session and password handling | Reproduced / Code | Partly fixed |
| S8 | High | Secrets committed to the repository | Code | Open |
| S9 | High | `history_app` accepts writes without authentication | Reproduced | Open |
| S10 | High | Vulnerable dependencies | Audit | Server fixed, client open |
| S11 | Medium | Anonymous callers control caching and heavy requests | Reproduced | Open |
| S12 | Medium | Information disclosure and missing security headers | Reproduced | Partly fixed |
| S13 | Low | CSV formula injection and third-party requests in the client | Code | Open |
| S14 | Medium | The client container serves the Vite development server | Code | Open |
| S15 | High | Deleting the `administrator` role succeeds and removes all admin access | Reproduced | **Fixed** |

The descriptions of S1 to S5 show how each worked **before** the fix. A deployed server stays
exposed until the new code is released. Check it for signs of earlier abuse: unknown accounts,
renamed roles and unexpected files in `public/uploads`.

## Security findings

### S1. Anonymous visitor to administrator (Critical)

Registration is open. `/api/rabc/*` only requires a login. `requirePermissions` grants everything to
any role *named* `admin`, `superadmin` or `administrator`. Reproduced: register, log in, rename your
own role to `admin`, and a station update that returned 403 returns 200. This also renames the role
for every other `staff` user.

- Where: `routes/public.auth.routes.js`, `routes/rabc.routes.js`, `middlewares/auth.js`
- Fix: require an administrator for `/api/rabc/*` and for registration; decide admin rights by a
  fixed role id or a permission, not a name.
- Behaviour change: self-registration stops being public. Confirm nothing relies on it.

**Fixed.** `/api/rabc/*` and both registration routes require an active administrator, checked in
the database on each request (`requireAdmin`). Registration keeps its URL. Create or promote an
administrator with `npm run admin:create -- <username> [email]`. Admin rights are still matched by
role name, which only administrators can now change.

### S2. SQL injection through JSON keys (Critical)

`updateStasiunByCode` builds the `SET` clause from the request body's property names. Values are
parameterised; names are not. Reproduced: a crafted key copied a password hash into a station field
that is then readable through the API.

- Where: `controllers/stasiun.controller.js`
- Fix: allow only a fixed list of column names.
- Behaviour change: none for the current client. This also fixes the empty network/UPT edit bug if
  empty names are mapped to `NULL`.

**Fixed.** `services/stationUpdate.service.js` allows only known columns and plain values, checked
before anything is written; other payloads get 400. The pool also sets `stringifyObjects`, and login
accepts strings only. An empty network or UPT name is still refused (now 400 instead of 500).

### S3. Path traversal in photo delete (Critical)

`photoPath` from the request body is joined to `public/` and deleted. Reproduced: a file outside
`public/` was deleted. Source files, `.env` and logs are within reach of the server process.

- Where: `controllers/stationPhoto.controller.js`
- Fix: delete only if the path is in that station's photo list **and** resolves inside
  `public/uploads`, as `services/documentStorage.service.js` already does for documents.
- Behaviour change: none for valid requests.

**Fixed.** Only a photo listed for that station can be deleted, and a file is removed only if it
resolves inside `public/uploads`.

### S4. Request forgery against the upstream API (Critical)

Path parameters are inserted into upstream URLs after URL decoding, so encoded slashes and `..`
escape the intended path. Reproduced on two **anonymous** routes (public image and public QC
summary): the upstream received requests for unrelated paths, with the API token attached, and the
query string could be chosen too.

- Where: `routes/qcImage.routes.js`, `controllers/qc.controller.js`, `services/externalApi.js`; the
  same pattern is used by latency, availability and signal routes.
- Fix: validate every parameter (date `YYYY-MM-DD`, station code and channel `[A-Z0-9]+`) before
  building a URL, and `encodeURIComponent` each segment.
- Behaviour change: malformed values get 400.

**Fixed.** `middlewares/validateParams.js` rejects dates that are not `YYYY-MM-DD`, and codes or
channels other than letters, digits, `_` and `-` (at most 16). Upstream path segments are
URL-encoded.

### S5. Stored cross-site scripting through uploads (High)

The photo filter trusts the client's MIME type and keeps the client's extension. Reproduced: an
`.html` file declared as `image/png` was stored and then served **without login** as `text/html`
with its script intact.

- Fix: allow `.jpg`, `.jpeg`, `.png`, `.webp`; check the file signature; generate the extension
  server side; send `X-Content-Type-Options: nosniff`.
- Behaviour change: non-image extensions are rejected.

**Fixed.** The stored type comes from the file's content (JPG, PNG, GIF or WEBP only), and
`/uploads` is served with `nosniff` and a sandboxing Content-Security-Policy, which also
neutralises files uploaded earlier.

### S6. Missing authorization (High)

Only station update and history update checked a permission. Any logged-in user could import
stations and upload or delete photos and documents.

**Fixed.** Every route that changes data now requires a permission: `station:update`,
`station:import`, `station_photo:upload`, `station_photo:delete`, `station_document:upload`,
`station_document:update`, `station_document:delete`, `station_history:update`. Administrators
pass all checks; no other role has any by default. Grant them with `npm run role:permissions`.
Per-UPT station filtering still does not exist.

### S7. Sessions and passwords (High)

| Issue | Evidence | Status |
|---|---|---|
| A token still works after logout, after the account is disabled and after it is deleted (up to 8 h) | Reproduced | **Fixed** |
| No login throttling: 100 wrong passwords in 8.7 s, all answered normally | Reproduced | **Fixed** |
| The role id is trusted from the token, so role changes apply only after re-login | Code | **Fixed** |
| Minimum password length is 4 | Code | Open |
| `JWT_SECRET` falls back to a public constant if unset; the local value is 13 characters | Code | Open |
| Cookie has `secure: false`; the listed production origins are plain HTTP, so credentials travel unencrypted | Code | Open |

**Fixed.** A token is accepted only while its session exists (a hash in `refresh_tokens`), and the
account and its role are read from the database on every request. Logout deletes the session.
Failed logins are limited per 15 minutes: 10 per account and address, 50 per address, 100 per
account; the answer is 429. The counters are in memory, and the client address depends on
`TRUST_PROXY`. A side effect of the per-account limit: someone can block an account for 15
minutes by failing 100 times from several addresses.

Still to do: serve over HTTPS and set `secure`; require a random secret of 32+ bytes and fail at
start-up without it; raise the password minimum.

### S8. Committed secrets (High)

- A BMKG FDSN username and password in `history_app/Cek_Stat_Metadata.ipynb` and
  `privat_dashboard/Cek_Stat_Metadata.ipynb`, already on remote branches.
- An upstream bearer token in the `.env.example` files and `docker-compose.yml`, and in git history
  (previously hardcoded in `routes/signal.routes.js`; the server code now reads
  `SIGNAL_UPSTREAM_TOKEN`).

Fix: **rotate both**, move them to environment variables, then consider cleaning git history.

### S9. `history_app` has no authentication (High)

It accepted a digitizer write and a history update without any credential (tested on the local
service, data restored), and `docker-compose.yml` publishes port 8000. Fix: keep it on an internal network and require a shared
service token from Express.

### S10. Dependencies (High)

| Project | Total | Critical | High | Direct packages affected |
|---|---|---|---|---|
| server | 17 | 2 | 12 | `axios`, `multer`, `mysql2`, `pm2` |
| client | 12 | 0 | 9 | `axios`, `react-router-dom`, `serve` |

The critical ones are transitive (`basic-ftp`, `proxy-addr`). npm reports non-breaking fixes for all
except `pm2` (major upgrade to 7). Many React Router advisories concern server rendering, which this
app does not use, but upgrading is still cheap. Run `npm audit fix` on a branch and retest.

### S11. Anonymous abuse (Medium)

- `?ttl=` on `/api/qc/public/summary/:date` sets the cache lifetime (999999999 seconds was accepted)
  and a large value forces a new upstream call every time.
- `/api/history/public` returns 13.4 MB and `/api/availability/public` can start a 90 s upstream
  call, with no rate limit.

### S12. Disclosure and headers (Medium)

- Database error text is returned to clients, for example unknown column names.
- The anonymous SLMON feed includes station IP addresses.
- `X-Powered-By: Express` is sent; `Content-Security-Policy`, `X-Content-Type-Options`,
  `X-Frame-Options`, `Strict-Transport-Security` and `Referrer-Policy` are absent. Add `helmet`.

**Headers fixed** with `helmet`; `X-Powered-By` is gone. Pictures under `/uploads` and
`/api/image/public` stay usable from other sites. The error text and the IP addresses are open.

### S13. Client (Low)

- CSV exports do not neutralise values starting with `=`, `+`, `-` or `@`, which spreadsheets run as
  formulas. Station text is user editable. All exports that quote fields now go through
  `utilities/csv.ts`; check the other export paths when fixing this.
- The sidebar logo loads from `placehold.co` on every page. Serve it locally.
- 33 debug `console.log` calls, many printing station records and form data, in
  `EditStationModal.tsx`, `StationHistory.tsx` and `StationMapDetail.tsx`.
- `client/.env.example` defines `VITE_API_KEY`, which no code reads. Remove it: any `VITE_` value
  that code does read is published in the bundle.

### S14. Development server in the client container (Medium)

`client/Dockerfile` runs `npm run dev -- --host`. A deployment built from it exposes the Vite
development server, which is not meant for production, serves unminified source and is much slower.
Fix: build with `npm run build` and serve `dist/` from a web server (the build now succeeds).

### S15. The administrator role can be deleted (High)

`DELETE /api/rabc/roles/:id` removes a role even when users hold it, because `users.role_id` is
`ON DELETE SET NULL`; the "role is in use" message is never reached. Deleting role 1 leaves no
administrator. Only an administrator can do this.

**Fixed.** Administrator roles and the default role for new users (id 2) cannot be deleted or
renamed, and a role that users hold cannot be deleted. The check locks the role row, so a user
cannot be added to it while it is being deleted. Deleting directly in the database is not
covered.

### Checked and found sound

All other SQL uses placeholders. Document upload and download are confined to the storage directory
(paths outside it were refused). CORS does not allow unlisted origins. The token is httpOnly and not
readable by scripts. No `dangerouslySetInnerHTML`; Leaflet icon HTML uses constants only. External
links use `rel="noopener noreferrer"`.

## Performance findings

### Server (measured, no Redis)

| Endpoint | Size | Gzipped | Time |
|---|---|---|---|
| `/api/availability` (12 months, what the page requests) | 16.9 MB | 750 KB | 19 s |
| `/api/history/public` | 13.4 MB | 383 KB | 0.8 s |
| `/api/dashboard/slmon/laststatus` | 479 KB | 48 KB | 3.1 s |
| `/api/stasiun/public/sensor` | 418 KB | 31 KB | 0.05 s |
| `/api/stasiun/public` | 382 KB | 29 KB | 0.04 s |
| `/api/qc/public/summary/:date` | 224 KB | 18 KB | 0.4 s |

| ID | Impact | Finding | Suggested fix | Behaviour change |
|---|---|---|---|---|
| P1 | High | No response compression; payloads shrink 8 to 35 times | `compression` middleware or at the reverse proxy | None |
| P2 | High | Availability sends a `channels` array per record that the client never reads | Drop it, or aggregate by month server side | API shape |
| P3 | High | No timeout on most upstream calls (QC, latency, site detail, images, signal), so requests can hang | Shared axios instance with a timeout | Slow calls fail with an error |
| P4 | High | Without Redis nothing is cached, so each visit to two pages sends one upstream call per station | Run Redis, or add an in-memory fallback; add a bulk site-quality endpoint | New endpoint |
| P5 | Medium | History responses carry 10.5 MB of `paz` JSON in total | Return `paz` only on request | API shape |
| P6 | Medium | 7-day latency query scans all ~136,000 rows (about 460 ms) and the table grows ~600 rows a day | Index `recorded_at`, filter on `recorded_at >= ?`, add retention | None |
| P7 | Medium | 7-day detail makes 7 upstream calls one after another | Run them in parallel with a limit | None |
| P8 | Low | QC routes cache the same data under two keys; two caching layers | Keep one layer | Cache keys |
| P9 | Low | CSV import and the availability cron query once per row | Batch with `IN (...)` and bulk insert | None |
| P10 | Low | Synchronous file writes in photo upload; unbounded database queue | `fs/promises`; set `queueLimit` | None |

### Client

| ID | Impact | Finding | Suggested fix |
|---|---|---|---|
| C1 | High | The dev proxy stalls on large responses on this PC (environment problem, see `CLAUDE.md`) | Keep-alive agent in `vite.config.ts` |
| C2 | High | `public/plot` (607 MB) is copied into every build | Serve it from the server or object storage |
| C3 | High | Station Quality and Station Performance send one request per station (over 1,000 in dev). Performance never shows the result | Remove the unused calls; use a bulk endpoint |
| C4 | High | The daily page loads each image about 22 times in dev, because components are declared inside the component | Move `ImagePanel` and `ChartGridSection` out of `StationDaily` |
| C5 | Medium | Station detail, availability detail and performance detail download all station records (about 380 KB), again on every station change, only to fill a code dropdown; the daily page downloads them twice to show one station | Use `/api/stasiun/codes` (14 KB) in `hooks/useStationCodes.ts`, and `/api/stasiun/bycode` |
| C6 | Medium | No route-level code splitting: main chunk 621 KB (171 KB gzipped); both Recharts (377 KB) and Chart.js (155 KB) ship | `React.lazy` per route; settle on one chart library |
| C7 | Medium | Dashboard polls 479 KB every 30 s and fetches 7-day latency it never draws | Poll less, compress, remove the unused call |
| C8 | Medium | About 550 DOM markers per map | Canvas renderer or clustering |
| C9 | Low | 745 KB TTF font | WOFF2 and subsetting |
| C10 | Low | Large derived lists recomputed on every render in some pages | `useMemo` after profiling |
| C11 | Low | Object URLs for daily images and CSV downloads are never revoked, so memory grows while the tab is open | Revoke in `ImageLoader.tsx` cleanup and after `downloadCsv` |

Client sizes come from a production bundle; request counts from a browser run in development, where
React Strict Mode doubles effects.

Fixing C3, C4, C5, C7 or C11 changes which requests the browser makes, so they were left out of the
refactor.

## Order of work

See [next-fixes.md](next-fixes.md).
