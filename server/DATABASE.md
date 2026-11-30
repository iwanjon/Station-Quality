# Database: ORM and migrations

The server uses [Sequelize](https://sequelize.org/docs/v6/) 6 for all queries and
[Umzug](https://github.com/sequelize/umzug) for migrations. There is no hand written SQL in the
application.

| Folder | Holds |
|---|---|
| `models/` | how the application reads and writes each table, and the relations |
| `migrations/` | every change to the database schema, in order |
| `database/` | connection to the migrator, seeder and schema check |
| `seeders/data/` | starting data for a new database, as JSON |
| `config/database.js` | the connection |

## Commands

Run them in `server/`. `migrate`, `migrate:undo` and `seed` only act when their switch is on,
either in `.env` or in the shell (`$env:DB_MIGRATE = 'true'`).

| Command | Effect | Switch |
|---|---|---|
| `npm run migrate` | apply pending migrations | `DB_MIGRATE=true` |
| `npm run migrate:status` | list applied and pending migrations | |
| `npm run migrate:undo` | undo the latest migration | `DB_MIGRATE=true` |
| `npm run seed` | add missing starting data; never changes existing rows | `DB_SEED=true` |
| `npm run db:setup` | `migrate`, then `seed` | both |
| `npm run db:check` | compare the models with the database | |

Each command prints the database it works on. Check that line.

## A new, empty database

```bash
# MYSQL_NAME in .env points at the new database
npm run db:setup
npm run admin:create -- <username> <email>   # set ADMIN_PASSWORD first
```

## An existing database (built by the old SQL files)

Run everything in `server/`. **The commands act on `MYSQL_NAME` from `.env`**, and with
`DB_MIGRATE=true` there, `npm run migrate` changes that database at once. Check the
`Database "..."` line that each command prints.

1. **Back it up**, outside the project folder (a dump contains password hashes). In Windows
   PowerShell do not use `>`: it writes a file that MySQL cannot read.

   ```powershell
   $bin = 'C:\Program Files\MySQL\MySQL Server 8.0\bin'
   New-Item -ItemType Directory -Force C:\backup
   & "$bin\mysqldump.exe" -u root -p --single-transaction --result-file=C:/backup/your_database.sql your_database
   ```

2. **Optional: try it on a copy first.**

   ```powershell
   & "$bin\mysql.exe" -u root -p -e "CREATE DATABASE db_trial"
   & "$bin\mysql.exe" -u root -p db_trial -e "source C:/backup/your_database.sql"
   $env:MYSQL_NAME = 'db_trial'      # overrides .env in this terminal only
   npm run migrate
   npm run db:check
   Remove-Item Env:MYSQL_NAME        # back to the database in .env
   ```

3. **Look before changing.** `db:check` only reads. On a database that has not been migrated it
   reports `table "documents" does not exist`; anything else it reports needs attention first.

   ```powershell
   npm run db:check
   ```

4. **Apply and verify.** `db:check` must answer `The models match the database.`

   ```powershell
   npm run migrate
   npm run db:check
   npm run migrate:status
   ```

`npm run seed` is not needed: the data is already there. `npm run migrate:status` creates the empty
`SequelizeMeta` table if it does not exist yet.

What happens:

| Migration | On an existing database |
|---|---|
| `001-baseline` | changes nothing; checks that the expected tables and columns exist, and stops if not |
| `002-documents` | creates the `documents` table if it is missing |
| `003-query-indexes` | adds two indexes, on `latency_history.recorded_at` and `availability.tanggal` |
| `004-document-permissions` | adds the three `station_document:*` permissions |

Migration progress is stored in the `SequelizeMeta` table. The old `migrations` and `seeders`
tables are no longer used and are left in place.

Differences between a new database and an old one, both harmless for this application:

- Some foreign key indexes have different names.
- Old databases carry a second foreign key on `stasiun_history.stasiun_id`
  (`stasiun_history_ibfk_1`) that conflicts with the first. New databases do not get it.
- The old file `011` (coordinates as `DECIMAL`) was never part of this migration set.

## Keep databases in sync

Migration files are the history of the schema: commit them to git. Each database remembers which
ones it has in `SequelizeMeta`, so the same two commands bring any database up to date.

| When | Run |
|---|---|
| After `git pull`, or on another machine or server | `npm install`, `npm run migrate`, `npm run db:check` |
| To see what a database is missing | `npm run migrate:status` |
| To take back the latest migration | `npm run migrate:undo` (removes what it added, including data in it) |

Change the schema only through a new migration. A column added by hand shows up in `db:check` as
`... is in the database but not in the model`.

If the baseline stops with `incomplete older schema`, the database predates old SQL file 010. Add
the listed tables or columns with the old files, which are in git history
(`git show master:server/migrations/<file>.sql`), then run `npm run migrate` again.

## Change the schema

Example: add an `owner` column to stations.

1. **Write a migration** with the next number, `migrations/005-station-owner.js`:

   ```js
   import { DataTypes as T } from 'sequelize';

   export async function up({ context: queryInterface }) {
     await queryInterface.addColumn('stasiun', 'owner', { type: T.STRING(50) });
   }

   export async function down({ context: queryInterface }) {
     await queryInterface.removeColumn('stasiun', 'owner');
   }
   ```

2. **Update the model** in `models/station.models.js`: `owner: T.STRING(50),`
3. **Use it** where needed. For stations that means the column list in
   `services/stationQuery.service.js`, and `EDITABLE_COLUMNS` in
   `services/stationUpdate.service.js` if users may change it.
4. **Test:** `npm test`. The tests build the test database from your migrations.
5. **Apply:** `npm run migrate`, then `npm run db:check`.
6. `history_app/models/models.py` (and the Django admin) describe the same tables. Update them if
   they use the table.

Rules:

- Never edit a migration that has been applied anywhere. Add a new one.
- Give every migration a working `down`, or make it throw with the reason.
- Never call `sequelize.sync()`. It changes tables outside the migrations.

## Writing queries

```js
import { Op } from 'sequelize';
import { Stasiun, Provinsi } from '../models/index.js';

const rows = await Stasiun.findAll({
  attributes: ['kode_stasiun', 'status'],           // only what you need
  where: { status: { [Op.ne]: 'dismantled' } },
  include: [{ model: Provinsi, as: 'provinsiRef', attributes: ['nama_provinsi'] }],
  raw: true,                                         // plain objects: faster for reading
  nest: true,
});
```

| Rule | Why |
|---|---|
| Check that request values are single values (`isScalar`) before putting them in `where` | an array becomes `IN (...)`, so `?code=a&code=b` would match two rows |
| Never pass request property names as column names; use an allow list | stops users writing other columns |
| Never put request values in `literal()` or `sequelize.query()` | that is where SQL injection returns |
| Use `include` or one `IN` query, not a query inside a loop | speed; the performance tests count queries |
| Pass `{ transaction }` to every call inside a transaction | otherwise the call runs outside it |
| Declare a `DATETIME` column written from text with `dateTimeText()` | `DataTypes.DATE` shifts a date without a time by the time zone |
| Do not add `defaultValue` or `allowNull` to models | the database applies them |

## Time zone

`DATETIME` columns hold local time. The server reads them in the time zone of the Node.js process
and does not change the database session. Run the server and MySQL in the same time zone.
