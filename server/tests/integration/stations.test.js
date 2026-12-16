import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, fileForm } from '../helpers/app.js';
import { PNG } from '../helpers/upstream.js';

const COLUMNS = [
  'stasiun_id', 'net', 'kode_stasiun', 'lintang', 'bujur', 'elevasi', 'lokasi', 'provinsi', 'provinsi_id',
  'upt_penanggung_jawab', 'upt_id', 'status', 'tahun_instalasi', 'jaringan', 'jaringan_id', 'prioritas',
  'keterangan', 'accelerometer', 'digitizer_komunikasi', 'sensor_broadband', 'sensor_accelerometer', 'tipe_shelter', 'lokasi_shelter', 'penjaga_shelter',
  'kondisi_shelter', 'assets_shelter', 'access_shelter', 'photo_shelter', 'penggantian_terakhir_alat', 'updated_at',
];

describe('stations', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.stop());

  const station = async (code) => (await app.staff.get(`/api/stasiun/bycode?code=${code}`)).body.data;

  describe('reading', () => {
    test('the list has every station with its reference names', async () => {
      const res = await app.anonymous.get('/api/stasiun/public');
      assert.equal(res.status, 200);
      assert.equal(res.body.length, await app.models.Stasiun.count());
      assert.deepEqual(Object.keys(res.body[0]), COLUMNS);
      assert.equal(res.body.find((s) => s.kode_stasiun === 'AAI').provinsi, 'Maluku');
    });

    test('the active list leaves out other statuses', async () => {
      await app.models.Stasiun.update({ status: 'nonaktif' }, { where: { kode_stasiun: 'ABJI' } });
      const res = await app.anonymous.get('/api/stasiun/public/active');
      assert.ok(res.body.every((s) => s.status === 'aktif'));
      assert.ok(!res.body.some((s) => s.kode_stasiun === 'ABJI'));
    });

    test('sensors come from the newest open history row', async () => {
      const { stasiun_id } = await station('AAI');
      const history = (channel, sensor_name, start_date, end_date = null) =>
        ({ stasiun_id, channel, sensor_name, start_date, end_date });
      await app.models.StasiunHistory.bulkCreate([
        history('SHZ', 'old', '2020-01-01'),
        history('BHZ', 'new', '2022-01-01'),
        history('SHZ', 'closed', '2023-01-01', '2024-01-01'),
        history('HNZ', 'acc', '2021-01-01'),
      ]);
      const row = (await app.anonymous.get('/api/stasiun/public/sensor')).body.find((s) => s.kode_stasiun === 'AAI');
      assert.equal(row.seismometer, 'new');
      assert.equal(row.accelerometer, 'acc');
      assert.equal(row.status_accelerometer, 'installed');
    });

    test('a row with a future end date is still in use', async () => {
      const { stasiun_id } = await station('AAI');
      await app.models.StasiunHistory.bulkCreate([
        { stasiun_id, channel: 'BHZ', sensor_name: 'planned removal', start_date: '2025-01-01', end_date: '2999-01-01' },
      ]);
      const row = (await app.anonymous.get('/api/stasiun/public/sensor')).body.find((s) => s.kode_stasiun === 'AAI');
      assert.equal(row.seismometer, 'planned removal');
    });

    test('the seismometer is shown as name and model', async () => {
      const { stasiun_id } = await station('AAII');
      const history = (channel, sensor_name, response, start_date, end_date = null) =>
        ({ stasiun_id, channel, sensor_name, start_date, end_date, paz: response && { name: response } });
      const listed = async () =>
        (await app.anonymous.get('/api/stasiun/public/sensor')).body.find((s) => s.kode_stasiun === 'AAII').seismometer;

      await app.models.StasiunHistory.create(history('HHZ', 'Ignored', 'NRL/Ignored/X.1.2/1', '2025-01-01'));
      assert.equal(await listed(), null, 'only SHZ and BHZ count');

      await app.models.StasiunHistory.bulkCreate([
        history('SHZ', 'Guralp', 'NRL/Guralp/CMG3T.120.1500/1', '2020-01-01'),
        history('BHZ', 'Sensor/20260311040821.42196.13', 'IA.BATI.BHZ.2026.070', '2024-01-01'),
        history('SHZ', 'Closed', 'NRL/Closed/Model.1.2/1', '2025-01-01', '2025-06-01'),
      ]);
      assert.equal(await listed(), 'Guralp - CMG3T', 'a described sensor wins over a newer unknown one');

      await app.models.StasiunHistory.create(
        history('BHZ', 'Nanometrics', 'NRL/Nanometrics/Trillium120Q.120.1500/1', '2026-01-01')
      );
      assert.equal(await listed(), 'Nanometrics - Trillium120Q', 'the newest of the described ones');

      await app.models.StasiunHistory.create(
        history('SHZ', 'Nanometrics Trillium 120 Horizon', 'NRL/Nanometrics/Trillium120Q.120.1500/1', '2019-01-01')
      );
      assert.equal(await listed(), 'Nanometrics Trillium 120 Horizon', 'a saved "Maker model" wins, as saved');
    });

    test('the accelerometer is active while an in-use row measures acceleration', async () => {
      const { stasiun_id } = await station('ABJI');
      const status = async () =>
        (await app.anonymous.get('/api/stasiun/public/sensor')).body.find((s) => s.kode_stasiun === 'ABJI').accelerometer_status;
      const add = (channel, input_unit, end_date = null) =>
        app.models.StasiunHistory.create({ stasiun_id, channel, input_unit, start_date: '2020-01-01', end_date });

      await add('SHZ', 'M/S');
      await add('HNZ', 'M/S**2', '2024-01-01');  // removed accelerometer
      await add('HNE', null);                     // no response, no unit
      assert.equal(await status(), 'inactive');

      await add('HNN', 'm/s**2', '2999-01-01');  // planned removal: still in use
      assert.equal(await status(), 'active');
    });

    test('the acceleration units metadata uses', async () => {
      const { isAccelerationUnit } = await import('../../services/stationQuery.service.js');
      for (const unit of ['M/S**2', 'm/s**2', 'M/S^2', 'm/s/s', 'M/S2', ' m / s ** 2 ']) assert.ok(isAccelerationUnit(unit), unit);
      for (const unit of ['M/S', 'm/s', 'M', 'COUNTS', 'M/S**3', '', null]) assert.ok(!isAccelerationUnit(unit), String(unit));
    });

    test('the accelerometer never shows an internal id', async () => {
      const { stasiun_id } = await station('AAII');
      await app.models.StasiunHistory.create(
        { stasiun_id, channel: 'HNZ', sensor_name: 'Sensor/20211126035547.328771.6', start_date: '2021-01-01' });
      const row = (await app.anonymous.get('/api/stasiun/public/sensor')).body.find((s) => s.kode_stasiun === 'AAII');
      assert.equal(row.accelerometer, null);
    });

    test('codes are sorted', async () => {
      const codes = (await app.staff.get('/api/stasiun/codes')).body.data.map((s) => s.kode_stasiun);
      assert.deepEqual(codes, [...codes].sort());
    });

    test('one station by code, ignoring letter case', async () => {
      assert.equal((await station('aai')).kode_stasiun, 'AAI');
      assert.equal((await app.staff.get('/api/stasiun/bycode?code=NOPE')).status, 404);
      assert.equal((await app.staff.get('/api/stasiun/bycode')).status, 400);
      assert.equal((await app.staff.get('/api/stasiun/bycode?code=AAI&code=ABJI')).status, 400);
    });

    test('reference names for forms', async () => {
      const { data } = (await app.staff.get('/api/stasiun/foreign-key-options')).body;
      assert.ok(data.provinces.includes('Maluku'));
      assert.ok(data.upts.length > 0 && data.networks.length > 0);
    });
  });

  describe('updating', () => {
    const update = (code, json, who = app.editor) => who.put(`/api/stasiun/${code}`, { json });

    test('saves the values and returns the station without ids', async () => {
      const res = await update('AAI', { lokasi: "O'Brien; --", tahun_instalasi: 2001, penggantian_terakhir_alat: '2024-03-15' });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.lokasi, "O'Brien; --");
      assert.equal(res.body.data.provinsi_id, undefined);
      assert.equal(new Date(res.body.data.penggantian_terakhir_alat).getTime(), new Date(2024, 2, 15).getTime());
      assert.ok(Date.now() - new Date(res.body.data.updated_at) < 60000);
    });

    test('saving the same values again succeeds', async () => {
      await update('AAI', { prioritas: 'P1' });
      assert.equal((await update('AAI', { prioritas: 'P1' })).status, 200);
    });

    test('new reference names are created once', async () => {
      await update('AAI', { jaringan: 'Net Baru' });
      await update('ABJI', { jaringan: 'Net Baru' });
      assert.equal(await app.models.Jaringan.count({ where: { nama_jaringan: 'Net Baru' } }), 1);
      assert.equal((await station('ABJI')).jaringan, 'Net Baru');
    });

    test('protected columns are ignored', async () => {
      const before = await station('AAI');
      await update('AAI', { kode_stasiun: 'XXX', stasiun_id: 9999, lokasi: 'moved' });
      assert.equal((await station('AAI')).stasiun_id, before.stasiun_id);
    });

    test('bad requests change nothing', async () => {
      const provinces = await app.models.Provinsi.count();
      assert.equal((await update('AAI', {})).status, 400);
      assert.equal((await update('AAI', { kode_stasiun: 'X' })).status, 400);
      assert.equal((await update('AAI', { unknown: 1 })).status, 400);
      assert.equal((await update('AAI', { provinsi: 'Atlantis', unknown: 1 })).status, 400);
      assert.equal(await app.models.Provinsi.count(), provinces);
      assert.equal((await update('NOPE', { lokasi: 'x' })).status, 404);
    });

    test('values the database refuses answer 500', async () => {
      for (const bad of [{ tahun_instalasi: 'abc' }, { net: 'TOOLONG' }, { penggantian_terakhir_alat: 'soon' }]) {
        assert.equal((await update('AAI', bad)).status, 500, JSON.stringify(bad));
      }
    });

    test('needs the station:update permission', async () => {
      assert.equal((await update('AAI', { lokasi: 'x' }, app.staff)).status, 403);
      assert.equal((await update('AAI', { lokasi: 'x' }, app.admin)).status, 200);
    });

    test('recently updated stations come first', async () => {
      await app.models.Stasiun.update({ updated_at: new Date(2020, 0, 1) }, { where: {} });
      await update('ABJI', { lokasi: 'latest' });
      const { data } = (await app.anonymous.get('/api/stasiun/public/recent-updates')).body;
      assert.equal(data.length, 5);
      assert.equal(data[0].kode_stasiun, 'ABJI');
    });
  });

  // The dashboard's "Recent updates" lists the newest `stasiun.updated_at`. MySQL moves it (ON UPDATE
  // CURRENT_TIMESTAMP) only when a `stasiun` value really changes; the station form also sets it.
  // A write to `stasiun_history` alone does not move it; history_app's metadata update sets it itself
  // when the metadata really changed (tested in history_app/tests/test_endpoints.py).
  describe('recent updates', () => {
    const OLD = new Date(2020, 0, 1);
    const recent = async () =>
      (await app.anonymous.get('/api/stasiun/public/recent-updates')).body.data.map((s) => s.kode_stasiun);
    const updatedAt = async (code) =>
      (await app.models.Stasiun.findOne({ where: { kode_stasiun: code }, raw: true })).updated_at.getTime();
    const stasiunId = async (code) => (await station(code)).stasiun_id;
    before(async () => {
      await app.models.Stasiun.update({ accelerometer: 'installed' }, { where: { kode_stasiun: 'AAI' } });
    });
    // Writing updated_at itself overrides ON UPDATE, so each test starts with every station equally old.
    const reset = () => app.models.Stasiun.update({ updated_at: OLD }, { where: {} });

    for (const [code, channel] of [['AAI', 'HNZ'], ['ABJI', 'BHZ']]) {
      test(`a ${channel} history row written alone does not list the station`, async () => {
        const stasiun_id = await stasiunId(code);
        await reset();
        const History = app.models.StasiunHistory;
        const row = await History.create({ stasiun_id, channel, sensor_name: 'before', start_date: '2020-01-01' });
        await History.update({ sensor_name: 'after', total_gain: 123 }, { where: { history_id: row.history_id } });
        await History.destroy({ where: { history_id: row.history_id } });
        assert.equal(await updatedAt(code), OLD.getTime());
      });
    }

    test('a script that changes a station value lists the station', async () => {
      await reset();
      await app.models.Stasiun.update({ accelerometer: 'not_installed' }, { where: { kode_stasiun: 'AAI' } });
      assert.notEqual(await updatedAt('AAI'), OLD.getTime());
      assert.equal((await recent())[0], 'AAI');
    });

    test('a script that writes the value already stored does not', async () => {
      await reset();
      const { accelerometer } = await station('AAI');
      await app.models.Stasiun.update({ accelerometer }, { where: { kode_stasiun: 'AAI' } });
      assert.equal(await updatedAt('AAI'), OLD.getTime());
    });

    test('saving the station form lists the station even when nothing changed', async () => {
      await reset();
      const { lokasi } = await station('ABJI');
      assert.equal((await app.editor.put('/api/stasiun/ABJI', { json: { lokasi } })).status, 200);
      assert.equal((await recent())[0], 'ABJI');
    });
  });

  describe('CSV import', () => {
    const HEADERS = [
      'net', 'kode_stasiun', 'lintang', 'bujur', 'elevasi', 'lokasi', 'provinsi', 'upt_penanggung_jawab',
      'status', 'tahun_instalasi', 'jaringan', 'prioritas', 'keterangan', 'accelerometer',
      'digitizer_komunikasi', 'tipe_shelter', 'lokasi_shelter', 'penjaga_shelter', 'kondisi_shelter',
      'assets_shelter', 'access_shelter', 'photo_shelter', 'penggantian_terakhir_alat', 'is_sample',
    ];
    const row = (code, values = {}) => {
      const all = {
        net: 'IA', kode_stasiun: code, lintang: '-1.25', bujur: '120.5', provinsi: 'Maluku',
        status: 'aktif', ...values,
      };
      return HEADERS.map((header) => all[header] ?? '').join(',');
    };
    const upload = (lines) => app.editor.post('/api/stasiun/import-csv', {
      form: fileForm('csvFile', 'stations.csv', 'text/csv', lines.join('\r\n')),
    });

    test('imports stations and creates unknown reference names', async () => {
      const res = await upload([
        HEADERS.join(','),
        row('NEW1', { jaringan: 'Imported Net', penggantian_terakhir_alat: '2023-05-06' }),
        row('NEW2', { provinsi: 'maluku', jaringan: 'Imported Net' }),
        row('SAMP', { is_sample: 'true' }),
      ]);
      assert.equal(res.status, 200);
      assert.equal(res.body.insertedCount, 2);
      const first = await station('NEW1');
      assert.equal(first.lintang, -1.25);
      assert.equal(first.jaringan, 'Imported Net');
      assert.equal(new Date(first.penggantian_terakhir_alat).getTime(), new Date(2023, 4, 6).getTime());
      assert.equal((await station('NEW2')).provinsi_id, first.provinsi_id);
      assert.equal(await app.models.Jaringan.count({ where: { nama_jaringan: 'Imported Net' } }), 1);
    });

    test('refuses codes that exist, whatever their case', async () => {
      const res = await upload([HEADERS.join(','), row('aai'), row('NEW3')]);
      assert.equal(res.status, 400);
      assert.equal(res.body.message, 'Stations already exist: aai');
    });

    test('one bad row rolls the whole file back', async () => {
      const res = await upload([
        HEADERS.join(','), row('ROLL1', { provinsi: 'Rolled Back' }), row('ROLL2', { net: 'TOOLONG' }),
      ]);
      assert.equal(res.status, 500);
      assert.equal(await app.models.Stasiun.count({ where: { kode_stasiun: 'ROLL1' } }), 0);
      assert.equal(await app.models.Provinsi.count({ where: { nama_provinsi: 'Rolled Back' } }), 0);
    });

    test('reports unusable files', async () => {
      assert.equal((await upload([HEADERS.join(',')])).status, 400);
      assert.match((await upload(['net', 'IA'])).body.message, /Missing required headers/);
      assert.ok((await upload([HEADERS.join(','), 'IA,SHORT'])).body.errors.length > 0);
      assert.equal((await app.editor.post('/api/stasiun/import-csv', { form: new FormData() })).status, 400);
    });
  });

  describe('site photos', () => {
    const upload = (code, name = 'site.png', content = PNG, type = 'image/png') =>
      app.editor.post(`/api/stasiun/${code}/upload-photo`, { form: fileForm('photo', name, type, content) });
    const remove = (code, photoPath) => app.editor.delete(`/api/stasiun/${code}/photo`, { json: { photoPath } });

    test('upload, serve and delete', async () => {
      const first = await upload('AAI');
      const second = await upload('AAI', 'other.jpeg');
      assert.equal(first.status, 200);
      const { photoPath } = first.body.data;
      assert.match(photoPath, /^\/uploads\/site_AAI_\d+\.png$/);
      assert.equal(second.body.data.allPhotos.split(',').length, 2);

      const served = await app.anonymous.get(photoPath);
      assert.equal(served.status, 200);
      assert.deepEqual(served.buffer, PNG);

      assert.equal((await remove('AAI', photoPath)).body.data.remainingPhotos, second.body.data.photoPath);
      assert.equal((await app.anonymous.get(photoPath)).status, 401); // gone, so it falls through to auth
      assert.equal((await remove('AAI', second.body.data.photoPath)).body.data.remainingPhotos, null);
      assert.equal((await remove('AAI', photoPath)).status, 400);
    });

    test('rejects unknown stations and missing files', async () => {
      assert.equal((await upload('NOPE')).status, 404);
      assert.equal((await app.editor.post('/api/stasiun/AAI/upload-photo', { form: new FormData() })).status, 400);
      assert.equal((await remove('AAI')).status, 400);
    });
  });
});
