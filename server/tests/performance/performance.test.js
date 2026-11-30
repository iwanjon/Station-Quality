// Guards against slowdowns: the number of queries per request, and generous time budgets with data
// of realistic size. Timings depend on the machine; raise the budgets with PERF_FACTOR=2.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, fileForm } from '../helpers/app.js';
import { USERS, PASSWORD } from '../helpers/database.js';

const FACTOR = Number(process.env.PERF_FACTOR) || 1;
const HISTORY_ROWS = 8000;
const LATENCY_DAYS = 120;

describe('performance', () => {
  let app;
  let queries = 0;

  before(async () => {
    app = await startApp();
    const stations = await app.models.Stasiun.findAll({ attributes: ['stasiun_id', 'kode_stasiun'], raw: true });
    const paz = { poles: Array.from({ length: 20 }, (_, i) => [i, -i]), zeros: [[0, 0]], gain: 1 };
    await app.models.StasiunHistory.bulkCreate(Array.from({ length: HISTORY_ROWS }, (_, i) => ({
      stasiun_id: stations[i % stations.length].stasiun_id,
      channel: ['SHZ', 'SHN', 'BHZ', 'HNZ'][i % 4], sensor_name: `sensor ${i}`, input_unit: 'M/S',
      start_date: new Date(2020, 0, 1 + (i % 900)), status: i % 2, paz,
    })));
    // 100 stations, one record a day.
    const records = [];
    for (let day = 0; day < LATENCY_DAYS; day++) {
      for (const { kode_stasiun } of stations.slice(0, 100)) {
        records.push({ sta: kode_stasiun, latency1: 1, latency2: 2, latency3: 3, recorded_at: new Date(Date.now() - day * 86400000) });
      }
    }
    await app.models.LatencyHistory.bulkCreate(records);
    app.models.sequelize.addHook('beforeQuery', 'count', () => { queries += 1; });
  });
  after(async () => {
    app.models.sequelize.removeHook('beforeQuery', 'count');
    await app.stop();
  });

  const countQueries = async (request) => {
    queries = 0;
    const res = await request();
    assert.ok(res.status < 400, `status ${res.status}`);
    return queries;
  };

  describe('queries per request (no query per row)', () => {
    const cases = [
      ['station list', () => app.anonymous.get('/api/stasiun/public'), 1],
      ['stations with sensors', () => app.anonymous.get('/api/stasiun/public/sensor'), 3],
      ['one station (session + station)', () => app.staff.get('/api/stasiun/bycode?code=AAI'), 2],
      ['all history', () => app.anonymous.get('/api/history/public'), 1],
      ['latency report', () => app.anonymous.get('/api/latency/history/7days'), 1],
      ['availability', () => app.anonymous.get('/api/availability/public'), 1],
      ['login (user, expired sessions, new session)', () => app.anonymous.post('/api/user/login', { json: { identifier: USERS.staff, password: PASSWORD } }), 3],
      ['permission check and update', () => app.editor.put('/api/stasiun/AAI', { json: { lokasi: 'x' } }), 4],
    ];
    for (const [name, request, expected] of cases) {
      test(name, async () => assert.equal(await countQueries(request), expected));
    }

    // Session, permission and one lookup for all fifty codes.
    test('CSV import checks existing codes with one query', async () => {
      const headers = 'net,kode_stasiun,lintang,bujur,elevasi,lokasi,provinsi,upt_penanggung_jawab,status,tahun_instalasi,jaringan,prioritas,keterangan,accelerometer,digitizer_komunikasi,tipe_shelter,lokasi_shelter,penjaga_shelter,kondisi_shelter,assets_shelter,access_shelter,photo_shelter,penggantian_terakhir_alat,is_sample';
      const rows = Array.from({ length: 50 }, (_, i) => `IA,${i === 0 ? 'AAI' : `P${i}`}${','.repeat(22)}`);
      queries = 0;
      const res = await app.editor.post('/api/stasiun/import-csv', {
        form: fileForm('csvFile', 'a.csv', 'text/csv', [headers, ...rows].join('\n')),
      });
      assert.equal(res.status, 400);
      assert.equal(queries, 3);
    });
  });

  const median = async (request, runs = 7) => {
    const times = [];
    await request(); // warm up
    for (let i = 0; i < runs; i++) {
      const start = performance.now();
      const res = await request();
      times.push(performance.now() - start);
      assert.ok(res.status < 400);
    }
    return times.sort((a, b) => a - b)[Math.floor(runs / 2)];
  };

  describe('response times (median)', () => {
    const budgets = [
      ['one station', '/api/stasiun/bycode?code=AAI', 150],
      ['recent updates', '/api/stasiun/public/recent-updates', 150],
      ['station list', '/api/stasiun/public', 400],
      ['stations with sensors', '/api/stasiun/public/sensor', 700],
      ['latency report', '/api/latency/history/7days', 400],
      [`all history (${HISTORY_ROWS} rows)`, '/api/history/public', 3000],
    ];
    for (const [name, url, budget] of budgets) {
      test(`${name} under ${budget} ms`, async (t) => {
        const ms = await median(() => app.staff.get(url));
        t.diagnostic(`${name}: ${ms.toFixed(0)} ms`);
        assert.ok(ms < budget * FACTOR, `${ms.toFixed(0)} ms`);
      });
    }
  });

  test('200 requests, 20 at a time, all succeed', async (t) => {
    const urls = ['/api/stasiun/public/recent-updates', '/api/stasiun/bycode?code=AAI', '/api/stasiun/codes', '/api/stasiun/foreign-key-options'];
    const start = performance.now();
    for (let batch = 0; batch < 10; batch++) {
      const results = await Promise.all(Array.from({ length: 20 }, (_, i) => app.staff.get(urls[i % urls.length])));
      assert.ok(results.every((r) => r.status === 200));
    }
    const seconds = (performance.now() - start) / 1000;
    t.diagnostic(`${(200 / seconds).toFixed(0)} requests per second`);
    assert.ok(seconds < 20 * FACTOR);
  });
});
