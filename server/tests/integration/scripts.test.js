// The scheduled tasks and the command line tools.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SERVER_DIR } from '../helpers/setup.js';
import { startUpstream } from '../helpers/upstream.js';
import { resetDatabase, closeDatabase, loadModels, USERS } from '../helpers/database.js';

const run = promisify(execFile);

/** Runs a script of the server, returning its exit code and output. */
const script = async (args, env = {}) => {
  try {
    const { stdout, stderr } = await run(process.execPath, args, { cwd: SERVER_DIR, env: { ...process.env, ...env } });
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    return { code: error.code, output: `${error.stdout}${error.stderr}` };
  }
};

describe('scripts', () => {
  let upstream;
  let models;
  before(async () => {
    upstream = await startUpstream();
    await resetDatabase();
    models = await loadModels();
  });
  after(async () => {
    await upstream.close();
    await closeDatabase();
  });

  describe('availability task', () => {
    test('stores one row per station that is not dismantled, once per day', async () => {
      await models.Stasiun.update({ status: 'dismantled' }, { where: { kode_stasiun: 'ABJI' } });
      const { runAvailabilityTask } = await import('../../scripts/fetchAvailabilityHistory.js');
      await runAvailabilityTask();
      await runAvailabilityTask();

      const { Op } = await import('sequelize');
      const expected = await models.Stasiun.count({ where: { status: { [Op.ne]: 'dismantled' } } });
      assert.equal(await models.Availability.count(), expected);
      const abji = await models.Stasiun.findOne({ where: { kode_stasiun: 'ABJI' }, raw: true });
      assert.equal(await models.Availability.count({ where: { stasiun_id: abji.stasiun_id } }), 0);
      const aai = await models.Stasiun.findOne({ where: { kode_stasiun: 'AAI' }, raw: true });
      const row = await models.Availability.findOne({ where: { stasiun_id: aai.stasiun_id }, raw: true });
      assert.equal(row.nilai_availability, 95);
      assert.equal(row.tanggal.getHours(), 0);
    });

    test('rethrows upstream errors so that the scheduler retries', async () => {
      upstream.override = () => [500, {}];
      const { runAvailabilityTask } = await import('../../scripts/fetchAvailabilityHistory.js');
      await assert.rejects(runAvailabilityTask());
      upstream.override = null;
    });
  });

  describe('latency task', () => {
    test('stores a snapshot of the feed', async () => {
      const { runLatencyTask } = await import('../../scripts/fetchLatencyHistory.js');
      await runLatencyTask();
      const rows = await models.LatencyHistory.findAll({ order: [['id', 'ASC']], raw: true });
      assert.equal(rows.length, 2);
      assert.deepEqual([rows[0].sta, rows[0].latency1, rows[1].latency1], ['AAI', 5, 172800]);
      assert.equal(rows[0].time_from_api.getTime(), Date.parse('2026-01-02T03:04:05Z'));
      assert.ok(rows[0].recorded_at);
    });

    test('does not store a stale feed (an old copy served because SLMON failed)', async () => {
      const { runLatencyTask } = await import('../../scripts/fetchLatencyHistory.js');
      const before = await models.LatencyHistory.count();
      upstream.override = (req, url) => (url.pathname === '/slmon' ? [200, { features: [{}], stale: true }] : undefined);
      await assert.rejects(runLatencyTask(), /stale/);
      upstream.override = null;
      assert.equal(await models.LatencyHistory.count(), before);
    });
  });

  describe('create-admin', () => {
    const createAdmin = (args, env) => script(['scripts/create-admin.js', ...args], env);
    const roleOf = async (username) => (await models.User.findOne({ where: { username }, raw: true }))?.role_id;

    test('promotes an existing user', async () => {
      assert.equal((await createAdmin([USERS.staff])).code, 0);
      assert.equal(await roleOf(USERS.staff), 1);
    });

    test('creates a new administrator with a long password', async () => {
      const result = await createAdmin(['boss', 'boss@example.test'], { ADMIN_PASSWORD: 'a-long-password-123' });
      assert.equal(result.code, 0, result.output);
      assert.equal(await roleOf('boss'), 1);
    });

    test('refuses short passwords and missing arguments', async () => {
      const short = await createAdmin(['weak', 'weak@example.test'], { ADMIN_PASSWORD: 'short' });
      assert.equal(short.code, 1);
      assert.equal(await roleOf('weak'), undefined);
      assert.match((await createAdmin([])).output, /Usage/);
    });
  });

  describe('role-permissions', () => {
    const command = (...args) => script(['scripts/role-permissions.js', ...args]);
    const granted = () => models.RolePermission.count({ where: { role_id: 2 } });

    test('grants and revokes, without duplicates', async () => {
      assert.match((await command()).output, /staff: \(none\)/);
      await command('staff', 'grant', 'station:import', 'station_photo:upload');
      const again = await command('staff', 'grant', 'station:import');
      assert.equal(again.code, 0, again.output);
      assert.equal(await granted(), 2);
      assert.match((await command('staff')).output, /\[x\] station:import/);
      await command('staff', 'revoke', 'station:import');
      assert.equal(await granted(), 1);
    });

    test('changes nothing when a name is wrong', async () => {
      const before = await granted();
      assert.equal((await command('staff', 'grant', 'station:read', 'no:such')).code, 1);
      assert.equal((await command('ghost', 'grant', 'station:read')).code, 1);
      assert.equal((await command('staff', 'destroy', 'station:read')).code, 1);
      assert.equal(await granted(), before);
    });
  });

  describe('database commands', () => {
    test('status and check', async () => {
      assert.match((await script(['scripts/db.js', 'status'])).output, /Pending: \(none\)/);
      assert.equal((await script(['scripts/db.js', 'check'])).code, 0);
    });

    test('migrate and seed need their switches', async () => {
      assert.match((await script(['scripts/db.js', 'migrate'], { DB_MIGRATE: 'false' })).output, /Skipped/);
      assert.match((await script(['scripts/db.js', 'seed'], { DB_SEED: 'false' })).output, /Skipped/);
    });

    test('an unknown command shows the usage', async () => {
      assert.equal((await script(['scripts/db.js', 'drop'])).code, 1);
    });
  });
});
