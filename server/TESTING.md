# Testing the server

A step-by-step guide to running the tests and writing new ones. No test framework needs to be
installed: the tests use the one built into Node.js (`node:test`).

## 1. One-time setup

You need Node.js 22 or newer and a running MySQL 8.

1. Install the packages:

   ```bash
   cd server
   npm install
   ```

2. Create an **empty database that only the tests use**:

   ```sql
   CREATE DATABASE stas_dummy;
   ```

3. Check that `server/.env` has your MySQL login (`MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASS`).
   The tests read only the connection settings from it.

> **The tests delete every table in the test database.** They refuse to run unless its name ends
> in `_test` or `_dummy` and differs from `MYSQL_NAME` in `.env`.

To use another name or server, set these before running:

| Variable | Default |
|---|---|
| `TEST_DB_NAME` | `stas_dummy` |
| `TEST_MYSQL_HOST`, `TEST_MYSQL_PORT`, `TEST_MYSQL_USER`, `TEST_MYSQL_PASS` | the values in `.env` |

PowerShell: `$env:TEST_DB_NAME = 'station_test'; npm test`
Bash: `TEST_DB_NAME=station_test npm test`

## 2. Run the tests

| Command | What it runs | Needs MySQL | Rough time |
|---|---|---|---|
| `npm run test:unit` | rules and helpers on their own | no | 5 s |
| `npm run test:db` | migrations, seeders, stored values | yes | 15 s |
| `npm run test:integration` | every feature through the HTTP API | yes | 1 min |
| `npm run test:security` | access control and hostile input | yes | 30 s |
| `npm test` | all four above | yes | 2 to 3 min |
| `npm run test:perf` | query counts and response times | yes | 30 s |
| `npm run audit` | known vulnerabilities in packages | no (internet) | 5 s |
| `npm run test:all` | `test`, `test:perf` and `audit` | yes | 3 to 4 min |
| `npm run test:coverage` | `test`, plus which lines were run | yes | 2 to 3 min |

**Run one test file at a time or one command at a time.** All of them share one test database, so
two runs at once would delete each other's data. The npm commands already run files one by one.

You do **not** need to start the server, Redis, `history_app` or the upstream API. The tests start
the application themselves and replace outside services with a fake.

### One file or one test

```bash
node --test --test-force-exit tests/integration/documents.test.js
node --test --test-force-exit --test-name-pattern="rolls the whole file back" tests/integration/stations.test.js
```

### See the application's log

Output from the application is hidden. To show it:

```powershell
$env:TEST_VERBOSE = '1'; npm run test:integration
```

Add `$env:DB_LOG = 'true'` to see the SQL statements too.

## 3. Read the results

```
ℹ tests 166
ℹ pass 162
ℹ fail 0
ℹ todo 4
```

- **pass / fail**: a change is ready only when `fail` is 0. Each failure prints the test name, the
  file and line, and the `actual` and `expected` values.
- **todo**: tests of problems that are known and not fixed yet. They show a red cross with a
  label such as `# S11`, but do not fail the run. See section 6.

## 4. What is covered

```
tests/
  helpers/      environment guard, test database, app starter, fake upstream services
  unit/         validation, image detection, CSV parsing, latency and availability rules
  database/     migrations on empty and existing databases, schema check, dates and time zone
  integration/  stations, update, CSV import, photos, documents, accounts, roles,
                history, availability, latency, upstream relays, scheduled tasks, CLI scripts
  security/     who may call each route, permissions, sessions, login limit, headers, injection,
                file paths, uploads
  performance/  queries per request, response times, concurrent requests
```

Every test file starts from the same data: the migrations, the sample stations, the roles and
permissions, and four accounts.

| Client in a test | Account | Can |
|---|---|---|
| `app.anonymous` | not logged in | public routes |
| `app.staff` | `test_staff` | signed-in routes |
| `app.editor` | `test_editor` | also change stations, photos, documents and history |
| `app.admin` | `test_admin` | everything |

All test accounts use the password `Passw0rd!test`. It exists only in the test database.

## 5. Write a new test

Create a file ending in `.test.js` in the matching folder, for example
`tests/integration/networks.test.js`:

```js
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../helpers/app.js';

describe('network names', () => {
  let app;
  before(async () => {
    app = await startApp(); // fresh test database, fake upstream, real app
  });
  after(() => app.stop());

  test('a new network name appears in the form options', async () => {
    const saved = await app.editor.put('/api/stasiun/AAI', { json: { jaringan: 'My Network' } });
    assert.equal(saved.status, 200);

    const options = await app.staff.get('/api/stasiun/foreign-key-options');
    assert.ok(options.body.data.networks.includes('My Network'));
  });
});
```

Useful pieces:

| Need | How |
|---|---|
| Send JSON | `app.staff.post(url, { json: {...} })` |
| Upload a file | `form: fileForm('file', 'a.txt', 'text/plain', 'content')` from `helpers/app.js` |
| Response | `res.status`, `res.body` (parsed JSON), `res.buffer`, `res.headers` |
| Look in the database | `app.models.Stasiun.findOne({ where: {...}, raw: true })` |
| Make the upstream fail | `app.upstream.override = () => [500, {}];` (reset it to `null` after) |
| See what was sent upstream | `app.upstream.requests` |
| Log in as someone else | `const session = await app.login('username');` |

Rules:

1. Import `helpers/setup.js` (or `helpers/app.js`, which does it) **before** application code, and
   load application modules with `await import(...)` in unit tests. This keeps tests away from the
   real database and services.
2. Start every file with `startApp()` or `resetDatabase()`, and close what you open.
3. Delete uploaded photos and documents through the API, so no files stay in `public/uploads` or
   `storage/documents`.
4. Test what a caller sees (status, response, database rows), not how the code is written.
5. A bug fix starts with a test that fails.

### When you change something

| Change | Do this |
|---|---|
| New route | Add it to the access list in `tests/security/access.test.js` (the test fails until you do), then add integration tests |
| New permission | Add it to a migration and `seeders/data/permissions.json`, to `EDITOR_PERMISSIONS` in `tests/helpers/database.js` and to `PERMISSION_ROUTES` in the access test |
| New column | Follow [DATABASE.md](DATABASE.md), run `npm run test:db` |
| New business rule | Unit test in `tests/unit/` |
| New query in a request | Add or update its query count in `tests/performance/` |
| New upstream call | Teach the fake in `tests/helpers/upstream.js` to answer it |

## 6. Known problems kept as `todo` tests

`tests/security/known-gaps.test.js` describes behaviour that is wanted but missing. IDs refer to
`docs/security-performance-review.md`; the order of work is in `docs/next-fixes.md`.

When you fix one, move the test next to the other tests of its feature and delete its
`{ todo: ... }` option. From then on the test protects the fix.

## 7. Performance tests

`tests/performance/` checks two things:

- **Queries per request.** A fixed number, so a query inside a loop is caught on any machine.
- **Response times** with 8,000 history rows. The limits are generous. On a slow or busy machine,
  raise them: `$env:PERF_FACTOR = '2'; npm run test:perf`.

## 8. Troubleshooting

| Message | Meaning and fix |
|---|---|
| `Refusing to test against "..."` | `TEST_DB_NAME` must end in `_test` or `_dummy` and differ from `.env` |
| `Unknown database 'stas_dummy'` | Create it (step 1.2) |
| `Access denied for user` | Fix the MySQL login in `.env` or set `TEST_MYSQL_*` |
| `ECONNREFUSED ... 3306` | MySQL is not running |
| Many unrelated failures | Two test runs at the same time, or something else using the test database |
| Only timing tests fail | Slow machine: set `PERF_FACTOR` |
| A test gets 429 | Too many failed logins in one file: send another `x-forwarded-for` header or use another account |
| The run does not end | Keep `--test-force-exit`; the Redis client retries in the background |

## 9. Running in CI (example)

Not set up in this repository yet. A GitHub Actions job would look like this:

```yaml
jobs:
  server-tests:
    runs-on: ubuntu-latest
    services:
      mysql:
        image: mysql:8
        env: { MYSQL_ROOT_PASSWORD: ci-only, MYSQL_DATABASE: station_test }
        ports: ['3306:3306']
        options: >-
          --health-cmd="mysqladmin ping -pci-only" --health-interval=10s --health-retries=10
    defaults:
      run: { working-directory: server }
    env:
      TEST_DB_NAME: station_test
      TEST_MYSQL_HOST: 127.0.0.1
      TEST_MYSQL_USER: root
      TEST_MYSQL_PASS: ci-only
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 24 }
      - run: npm ci
      - run: npm test
      - run: npm run audit
```
