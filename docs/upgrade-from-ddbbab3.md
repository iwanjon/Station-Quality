# Upgrading the server from commit `ddbbab3` (without Docker)

Part A is done on the development PC, part B on the server. Commands for the server are for Linux
with PM2; alternatives are noted.

**What was tested (2026-11-30):** on a database built by the `ddbbab3` migration commands, the new
migrations applied cleanly, old and new code answered the same, no rows were lost, and `ddbbab3` still
worked on the upgraded database. A clean production install of the new server loads. **Not tested:**
your server itself, PM2 and the web server in front.

## Warnings

1. **Never run `git clean` or `git stash -u` on the server.** Uploaded photos and documents are
   files in `server/public/uploads` and `server/storage/documents` that git does not track.
2. **The new server needs new settings** (B3). Without them the dashboard map and signal images fail.
3. **Stop the apps before changing the code.** PM2 watches the server folder and would restart it
   half updated.

## What changes for users

- Everyone must log in again.
- Only administrators can change data until a role is given permissions (B9).
- Registration and role management need an administrator. Anything that called
  `/api/register/public/*` or `/api/rabc/*` without one stops working.
- Ten wrong passwords block that account from that address for 15 minutes.

## A. On the development PC (PowerShell)

1. Check:

   ```powershell
   cd "e:\stasiun quality\Station-Quality"
   git switch feature/server-orm
   cd server; npm run test:all; cd ..
   cd client; npm run build; cd ..
   ```

2. Commit. No `.env` file may appear in the list.

   ```powershell
   git add -A
   git status
   git commit -m "security fixes, station edit form, seismometer column, upgrade guide"
   ```

3. **Make sure the GitHub repository is private** before pushing. `docs/` lists open weaknesses, and
   the history contains a password and an API token.

4. Merge into the branch the server pulls (`master` here) and push:

   ```powershell
   git fetch origin
   git switch master
   git pull --ff-only
   git merge --no-ff feature/server-orm
   cd server; npm install; npm test; cd ..
   git push origin master
   ```

## B. On the server

Run from the project folder.

### B1. See how it runs today

```bash
node -v                          # 22 or newer is required (see B6)
git branch --show-current
git log -1 --oneline             # expect ddbbab3
git status                       # local changes
git diff                         # what they are: keep a note
pm2 list                         # app names: expected web-server and scheduler
grep -E '^(PORT|MYSQL_HOST|MYSQL_USER|MYSQL_NAME)=' server/.env
sudo nginx -T 2>/dev/null | grep -nE "server_name|listen|root|proxy_pass|X-Forwarded-For"
ls client/dist | head
```

This tells you three things: the app names (PM2, or a `systemd` service), whether a web server such
as nginx is in front, and whether the client is served as built files from `client/dist`.

### B2. Back up

```bash
mkdir -p ~/sqc-backup
DB=your_database        # MYSQL_NAME
DBUSER=your_user        # MYSQL_USER
mysqldump -h localhost -u $DBUSER -p --single-transaction --no-tablespaces $DB > ~/sqc-backup/$DB.sql
tail -1 ~/sqc-backup/$DB.sql                     # must say "Dump completed"
cp server/.env ~/sqc-backup/server.env
cp client/.env ~/sqc-backup/client.env
git rev-parse HEAD > ~/sqc-backup/commit.txt
git diff > ~/sqc-backup/local-changes.diff
cp -r client/dist ~/sqc-backup/dist              # if it exists
cp -r server/public/uploads ~/sqc-backup/uploads
[ -d server/storage ] && cp -r server/storage ~/sqc-backup/storage
```

### B3. Add the new settings to `server/.env`

Edit the file; do not replace it.

| Setting | Value |
|---|---|
| `SLMON_URL` | the full address in the old `externalApi.js` |
| `SIGNAL_UPSTREAM_URL` | the address in the old `signal.routes.js`, **up to `/qc/data/signal`**, without date, code and channel |
| `SIGNAL_UPSTREAM_TOKEN` | the token after `Bearer` in that file (or the new one, if you have changed it) |
| `JWT_SECRET` | 32 or more random characters: `openssl rand -base64 48` |
| `TRUST_PROXY` | `1` with one web server in front, `0` if browsers connect to the server directly |
| `LATENCY_SOURCE_URL` | only if `PORT` is not 5000: `http://localhost:PORT/api/dashboard/slmon/laststatus` |

Read the old values (this works before and after updating):

```bash
git show ddbbab3:server/services/externalApi.js | grep -n "slmon.*json"
git show ddbbab3:server/routes/signal.routes.js
```

With nginx and `TRUST_PROXY=1`, the `location` that forwards to the API must contain this line.
Without it all users count as one address for the login limit:

```nginx
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

Then `sudo nginx -t && sudo systemctl reload nginx`.

### B4. Stop the apps

Downtime starts here. The database keeps running.

```bash
pm2 stop web-server scheduler
```

With `systemd`: `sudo systemctl stop your-service`.

**Stop `history_app` too** (`sudo systemctl stop history_app.service`), and pause its cron jobs. Left
running, it can deadlock with the migration and block both. Start it again in B8.

### B5. Get the new code

```bash
git stash push -m server-local      # only if B1 showed local changes; never add -u
git fetch origin
git switch master
git pull --ff-only
git stash pop                       # only if you stashed; resolve any conflict
git log -1 --oneline
```

`client/vite.config.ts` changed in the new code, so a local edit to it (for example a `base` path)
may conflict. Keep your setting.

If the server cannot reach GitHub: on the PC run `git bundle create sqc.bundle ddbbab3..master`,
copy the file over, then `git switch master` and `git pull --ff-only /path/sqc.bundle master`.

### B6. Install the server packages

If `node -v` was below 22, upgrade Node first (for example `nvm install 22`).

```bash
cd server
npm ci --omit=dev
```

This needs access to the npm registry.

### B7. Check, migrate, check

```bash
npm run db:check
```

| Answer | Meaning |
|---|---|
| `The models match the database.` | continue |
| `table "documents" does not exist` | continue; the migration creates it |
| anything else | **stop**, go back (see below) and look into it |

Check that the `Database "..."` line names the right database, then:

```bash
DB_MIGRATE=true npm run migrate
npm run db:check                    # The models match the database.
npm run migrate:status              # Pending: (none)
npm run role:permissions            # must list administrator and staff
```

If a migration stops with `incomplete older schema`, nothing was changed; see
`server/DATABASE.md`. If the permissions list is empty or a role is missing, run
`DB_SEED=true npm run seed` (it only adds what is missing).

### B8. Build the client and start

```bash
cd ../client
npm ci
npm run build                       # uses client/.env: check VITE_SERVER_BASE_URL is the public API address
```

Publish `client/dist` where the web server reads it (nothing to do if it already serves that
folder). If the client runs as a Vite development server instead, restart that process.

```bash
cd ../server
pm2 restart ecosystem.config.cjs --update-env
pm2 logs web-server --lines 50 --nostream
pm2 save
```

With `systemd`: `sudo systemctl start your-service`. Start `history_app`, its cron jobs and the
scheduler the way they ran before.

### B9. Accounts and permissions

The old version let anyone register and change roles. Look for accounts and roles you do not know:

```bash
mysql -h localhost -u $DBUSER -p $DB -e "SELECT u.user_id, u.username, u.email, r.role_name, u.is_active, u.created_at FROM users u LEFT JOIN roles r ON r.role_id = u.role_id ORDER BY u.created_at; SELECT * FROM roles;"
```

Look in `server/public/uploads` for files that are not pictures. Then make sure there is an
administrator, and give other roles what they need (in `server/`):

```bash
npm run admin:create -- YOUR_USERNAME
npm run role:permissions
npm run role:permissions -- staff grant station:import station_photo:upload
```

### B10. Verify

```bash
curl -s http://localhost:5000/api/stasiun/public/recent-updates
curl -sI http://localhost:5000/api/stasiun/public/recent-updates | grep -i -E 'x-frame|x-powered'
```

The first returns station codes. The second shows `X-Frame-Options: DENY` and no `X-Powered-By`.

In the browser: log in; open the dashboard (map and seismometer column); open a station, check its
photos, edit a field, upload and download a document; open a daily page for its images; log out.

## Going back to `ddbbab3`

The database changes only add things, so the old code works on the upgraded database. Restoring the
dump is not needed. Going back also brings back the old security holes.

```bash
pm2 stop web-server scheduler
git switch --detach ddbbab3
cd server && npm ci --omit=dev
cd .. && mv client/dist ~/sqc-backup/dist-new && cp -r ~/sqc-backup/dist client/dist   # built client only
cd server && pm2 restart ecosystem.config.cjs --update-env
```
