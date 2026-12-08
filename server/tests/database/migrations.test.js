import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/setup.js';
import { emptyDatabase, migrate, closeDatabase, loadModels } from '../helpers/database.js';

after(closeDatabase);

describe('database migrations', () => {
  let models;
  let queryInterface;
  let createMigrator;
  let runSeeders;
  let findSchemaDrift;

  const tables = async () => (await queryInterface.showAllTables()).map((t) => String(t).toLowerCase()).sort();
  const indexNames = async (table) => (await queryInterface.showIndex(table)).map((index) => index.name);

  before(async () => {
    models = await loadModels();
    queryInterface = models.sequelize.getQueryInterface();
    ({ createMigrator } = await import('../../database/migrator.js'));
    ({ runSeeders } = await import('../../database/seed.js'));
    ({ findSchemaDrift } = await import('../../database/check.js'));
    await emptyDatabase();
  });

  test('an empty database gets every table', async () => {
    const applied = await migrate();
    assert.deepEqual(applied.map((m) => m.name), ['001-baseline.js', '002-documents.js', '003-query-indexes.js', '004-document-permissions.js', '005-history-location-code.js', '006-slmon-sensors.js']);
    for (const model of Object.values(models.sequelize.models)) {
      assert.ok((await tables()).includes(String(model.getTableName()).toLowerCase()), model.name);
    }
  });

  test('running again changes nothing', async () => {
    assert.deepEqual(await migrate(), []);
  });

  test('the models match the database', async () => {
    assert.deepEqual(await findSchemaDrift(), []);
  });

  test('the schema check reports a difference', async () => {
    await queryInterface.addColumn('provinsi', 'extra', { type: 'INT' });
    try {
      assert.match((await findSchemaDrift()).join(), /provinsi\.extra is in the database but not in the model/);
    } finally {
      await queryInterface.removeColumn('provinsi', 'extra');
    }
  });

  test('unique values are enforced', async () => {
    const duplicates = [
      [models.Role, { role_name: 'dup' }],
      [models.Permission, { permission_name: 'dup' }],
      [models.Stasiun, { kode_stasiun: 'DUP' }],
      [models.User, { username: 'dup', email: 'dup@example.test', password_hash: 'x' }],
    ];
    for (const [model, values] of duplicates) {
      await model.create(values);
      await assert.rejects(model.create(values), { name: 'SequelizeUniqueConstraintError' }, model.name);
      await model.destroy({ where: values });
    }
  });

  test('deleting a station removes its history and documents', async () => {
    const station = await models.Stasiun.create({ kode_stasiun: 'GONE' });
    await models.StasiunHistory.create({ stasiun_id: station.stasiun_id });
    await models.Document.create({ stasiun_id: station.stasiun_id, file_name: 'a', file_path: 'b' });
    await models.Stasiun.destroy({ where: { stasiun_id: station.stasiun_id } });
    assert.equal(await models.StasiunHistory.count(), 0);
    assert.equal(await models.Document.count(), 0);
  });

  test('seeding adds the starting data once', async () => {
    await runSeeders();
    const counts = async () => Promise.all(
      [models.Stasiun, models.Provinsi, models.Upt, models.Jaringan, models.Role, models.Permission]
        .map((model) => model.count())
    );
    const first = await counts();
    assert.ok(first.every((n) => n > 0));
    await runSeeders();
    assert.deepEqual(await counts(), first);
  });

  test('seeding never changes stations that exist', async () => {
    await models.Stasiun.update({ lokasi: 'edited' }, { where: { kode_stasiun: 'AAI' } });
    await runSeeders();
    const station = await models.Stasiun.findOne({ where: { kode_stasiun: 'AAI' }, raw: true });
    assert.equal(station.lokasi, 'edited');
  });

  test('a database from the old SQL runner is adopted without changes', async () => {
    await queryInterface.dropTable('SequelizeMeta'); // what such a database looks like
    await queryInterface.dropTable('documents'); // added after migration 010
    const stations = await models.Stasiun.count();
    await migrate();
    assert.equal(await models.Stasiun.count(), stations);
    assert.ok((await tables()).includes('documents'));
    assert.deepEqual(await findSchemaDrift(), []);
  });

  test('an incomplete old database is refused', async () => {
    await queryInterface.dropTable('SequelizeMeta');
    await queryInterface.removeColumn('upt', 'status');
    await assert.rejects(migrate(), (error) => /upt lacks: status/.test(error.cause?.message ?? error.message));
    await queryInterface.addColumn('upt', 'status', { type: 'TINYINT(1)', defaultValue: 1 });
    await migrate();
  });

  test('later migrations can be undone and applied again', async () => {
    const migrator = createMigrator({ logger: undefined });
    await migrator.down({ to: '003-query-indexes.js' });
    assert.ok(!(await indexNames('latency_history')).includes('idx_latency_history_recorded_at'));
    await migrator.up();
    assert.ok((await indexNames('latency_history')).includes('idx_latency_history_recorded_at'));
    assert.ok('location_code' in (await queryInterface.describeTable('stasiun_history')));
  });

  test('the document permissions exist after migrating, once', async () => {
    const where = { permission_name: 'station_document:upload' };
    assert.equal(await models.Permission.count({ where }), 1);
    await runSeeders();
    assert.equal(await models.Permission.count({ where }), 1);
  });

  test('the baseline cannot be undone', async () => {
    const migrator = createMigrator({ logger: undefined });
    await assert.rejects(migrator.down({ to: 0 }), (error) => /cannot be undone/.test(error.cause?.message ?? error.message));
    assert.ok((await tables()).includes('stasiun'));
  });
});

describe('how values are stored', () => {
  let models;
  before(async () => {
    models = await loadModels();
  });

  test('dates written as text are not shifted by the time zone', async () => {
    const { Stasiun, sequelize } = models;
    await emptyDatabase();
    await migrate();
    await Stasiun.create({ kode_stasiun: 'DATE', penggantian_terakhir_alat: '2024-03-15' });
    const [[row]] = await sequelize.query(
      "SELECT DATE_FORMAT(penggantian_terakhir_alat, '%Y-%m-%d %H:%i') AS d FROM stasiun WHERE kode_stasiun = 'DATE'"
    );
    assert.equal(row.d, '2024-03-15 00:00');
    const read = await Stasiun.findOne({ where: { kode_stasiun: 'DATE' }, raw: true });
    assert.equal(read.penggantian_terakhir_alat.getTime(), new Date(2024, 2, 15).getTime());
  });

  test('times written by the database read back as the current time', async () => {
    const { User } = models;
    await User.create({ username: 'clock', email: 'clock@example.test', password_hash: 'x' });
    const user = await User.findOne({ where: { username: 'clock' }, raw: true });
    assert.ok(Math.abs(Date.now() - user.created_at.getTime()) < 60000, user.created_at.toISOString());
  });

  test('saving unchanged values still reports the row as found', async () => {
    const { Stasiun } = models;
    const [matched] = await Stasiun.update({ kode_stasiun: 'DATE' }, { where: { kode_stasiun: 'DATE' } });
    assert.equal(matched, 1);
  });
});
