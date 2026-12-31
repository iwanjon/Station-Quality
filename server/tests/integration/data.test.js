// History, availability, latency and the endpoints that relay upstream services.
import { describe, test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { literal } from 'sequelize';
import { startApp } from '../helpers/app.js';
import { PNG, SLMON_FEED } from '../helpers/upstream.js';

describe('station data', () => {
  let app;
  let aai;
  before(async () => {
    app = await startApp();
    aai = await app.models.Stasiun.findOne({ where: { kode_stasiun: 'AAI' }, raw: true });
  });
  beforeEach(() => {
    app.upstream.requests.length = 0;
    app.upstream.override = null;
  });
  after(() => app.stop());

  describe('instrument history', () => {
    let rows;
    before(async () => {
      const history = (values) => ({ stasiun_id: aai.stasiun_id, input_unit: 'M/S', status: 0, ...values });
      rows = await app.models.StasiunHistory.bulkCreate([
        history({ channel: 'SHZ' }),
        history({ channel: 'SHE', status: 1, paz: { gain: 2 }, response_path: '/static/a.jpg', total_gain: 314572500 }),
        history({ channel: 'HNZ', status: 1, input_unit: ' M/S**2' }),
      ]);
    });

    test('metadata dates are answered as the UTC values history_app stored', async () => {
      await app.models.StasiunHistory.update(
        { start_date: literal("'2020-01-01 00:00:00'"), end_date: literal("'2021-06-30 23:59:59'"), location_code: '10' },
        { where: { history_id: rows[0].history_id } },
      );
      const data = (await app.staff.get('/api/station-history/bycode?code=AAI')).body.data;
      const row = data.find((r) => r.history_id === rows[0].history_id);
      assert.deepEqual([row.start_date, row.end_date, row.location_code], ['2020-01-01T00:00:00Z', '2021-06-30T23:59:59Z', '10']);
      assert.equal(data.find((r) => r.history_id === rows[1].history_id).end_date, null);
    });

    test('active rows first, then by unit and channel', async () => {
      const { data } = (await app.staff.get('/api/station-history/bycode?code=AAI')).body;
      assert.deepEqual(data.map((r) => r.channel), ['SHE', 'HNZ', 'SHZ']);
      assert.equal(data[0].kode_stasiun, 'AAI');
      assert.equal(data[0].status, 1);
      assert.equal(data[0].total_gain, 314572500);
      assert.deepEqual(data[0].paz, { gain: 2 });
    });

    test('status follows the end date: empty or still ahead means in use', async () => {
      const [future] = await app.models.StasiunHistory.bulkCreate([
        { stasiun_id: aai.stasiun_id, channel: 'BHZ', input_unit: 'M/S', status: 0, end_date: literal("'2999-01-01 00:00:00'") },
      ]);
      try {
        const { data } = (await app.staff.get('/api/station-history/bycode?code=AAI')).body;
        const status = Object.fromEntries(data.map((r) => [r.channel, r.status]));
        assert.deepEqual(status, { BHZ: 1, SHE: 1, HNZ: 1, SHZ: 0 });
        assert.equal(data.at(-1).channel, 'SHZ'); // ended rows last
      } finally {
        await future.destroy();
      }
    });

    test('all rows, anonymous and signed in', async () => {
      assert.equal((await app.anonymous.get('/api/history/public')).body.data.length, 3);
      assert.equal((await app.staff.get('/api/station-history')).body.data.length, 3);
    });

    test('by station id', async () => {
      const res = await app.staff.get(`/api/station-history/station/${aai.stasiun_id}`);
      assert.equal(res.status, 200);
      assert.equal(res.body.data.length, 3);
      assert.deepEqual((await app.staff.get('/api/station-history/station/999999')).body.data, []);
    });

    test('unknown codes give nothing; a code is required', async () => {
      assert.deepEqual((await app.staff.get('/api/station-history/bycode?code=NOPE')).body.data, []);
      assert.equal((await app.staff.get('/api/station-history/bycode')).status, 400);
    });

    test('the response plot URL', async () => {
      const found = await app.staff.get(`/api/station-history/${rows[1].history_id}/response`);
      assert.equal(found.body.data, 'http://history.example.test/static/a.jpg');
      const none = await app.staff.get(`/api/station-history/${rows[0].history_id}/response`);
      assert.deepEqual([none.body.success, none.body.data], [false, null]);
      assert.equal((await app.staff.get('/api/station-history/999999/response')).status, 500);
    });

    test('refresh is passed to history_app', async () => {
      const res = await app.editor.put(`/api/station-history/station/${aai.stasiun_id}`);
      assert.equal(res.status, 200);
      assert.deepEqual(app.upstream.requests.map((r) => `${r.method} ${r.url}`), ['PUT /history/AAI']);
    });

    test('a history_app failure is passed on with its reason', async () => {
      const refresh = () => app.editor.put(`/api/station-history/station/${aai.stasiun_id}`);
      try {
        app.upstream.override = (req, url) => (url.pathname.startsWith('/history/')
          ? [502, { detail: 'metadata service unavailable: down' }] : undefined);
        const failed = await refresh();
        assert.equal(failed.status, 502);
        assert.equal(failed.body.message, 'history_app: metadata service unavailable: down');

        app.upstream.override = (req, url) => (url.pathname.startsWith('/history/') ? 'hang' : undefined);
        const slow = await refresh();
        assert.equal(slow.status, 504);
        assert.match(slow.body.message, /did not answer within 1\.5 s/);
      } finally {
        app.upstream.override = null;
      }
    });

    test('metadata downloads come from history_app as files', async () => {
      const sc3ml = await app.staff.get('/api/station-history/metadata/AAI/sc3ml');
      assert.equal(sc3ml.status, 200);
      assert.match(sc3ml.headers.get('content-type'), /^application\/xml/);
      assert.match(sc3ml.headers.get('content-disposition'), /^inline; filename="IA\.AAI\.sc3ml\.xml"$/);
      assert.equal(sc3ml.buffer.toString(), '<seiscomp>/stasiun_metadata/AAI/sc3ml</seiscomp>');
      const xml = await app.staff.get('/api/station-history/metadata/AAI/stationxml');
      assert.match(xml.headers.get('content-disposition'), /^inline; filename="IA\.AAI\.station\.xml"$/);
      assert.deepEqual(app.upstream.requests.map((r) => `${r.method} ${r.url}`),
        ['GET /stasiun_metadata/AAI/sc3ml', 'GET /stasiun_metadata/AAI/stationxml']);

      assert.equal((await app.staff.get('/api/station-history/metadata/AAI/pdf')).status, 400);
      assert.equal((await app.staff.get('/api/station-history/metadata/NOPE/sc3ml')).status, 404);
      assert.equal((await app.staff.get('/api/station-history/metadata/A..B/sc3ml')).status, 400);
      assert.equal(app.upstream.requests.length, 2); // none of those reached history_app
    });

    test('metadata download failures', async () => {
      const get = () => app.staff.get('/api/station-history/metadata/AAI/sc3ml');
      try {
        app.upstream.override = () => [400, { detail: 'stasiun inventory not found.' }];
        assert.equal((await get()).status, 404);
        app.upstream.override = () => [502, { detail: 'the metadata service does not provide SC3ML' }];
        const failed = await get();
        assert.equal(failed.status, 502);
        assert.equal(failed.body.message, 'history_app: the metadata service does not provide SC3ML');
        app.upstream.override = () => 'hang';
        assert.equal((await get()).status, 504);
      } finally {
        app.upstream.override = null;
      }
    });

    test('a failing history_app is reported', async () => {
      app.upstream.override = () => [500, { error: 'x' }];
      const res = await app.editor.put(`/api/station-history/station/${aai.stasiun_id}`);
      assert.equal(res.status, 502); // the gateway failed, not this server
      assert.equal(res.body.message, 'history_app: it answered with status 500');
      assert.equal((await app.editor.put('/api/station-history/station/999999')).status, 500);
    });
  });

  describe('availability', () => {
    const range = 'start_date=2026-01-01&end_date=2026-01-02';

    test('known stations only; stations without data have a null record', async () => {
      await app.models.Stasiun.update({ status: 'dismantled' }, { where: { kode_stasiun: 'ABJI' } });
      const { body } = await app.anonymous.get(`/api/availability/public?${range}`);
      assert.equal(body.data.ZZUNKNOWN, undefined);
      assert.equal(body.data.ABJI, undefined, 'dismantled');
      assert.equal(body.data.AAI[0].availability, 63.33);
      assert.deepEqual(body.data.AAFM, [{ timestamp: '2026-01-01', availability: null }]);
      assert.equal(body.meta.matchedStations, 1);
      assert.equal(app.upstream.requests[0].authorization, 'Bearer test-api-key');
    });

    test('one station', async () => {
      assert.equal((await app.staff.get(`/api/availability/AAI?${range}`)).body.data.AAI.length, 1);
      assert.equal((await app.staff.get('/api/availability/ABJI')).status, 404);
      assert.equal((await app.staff.get('/api/availability/NOPE')).status, 404);
    });

    test('reversed dates are refused', async () => {
      const res = await app.staff.get('/api/availability?start_date=2026-01-02&end_date=2026-01-01');
      assert.equal(res.status, 400);
    });

    test('an upstream failure answers 500', async () => {
      app.upstream.override = () => [502, {}];
      assert.equal((await app.staff.get(`/api/availability?${range}`)).status, 500);
    });
  });

  describe('latency history', () => {
    test('daily on and off counts of the last week', async () => {
      const at = (daysAgo, sta, latency) => ({
        sta, latency1: latency, latency2: latency, latency3: latency,
        recorded_at: new Date(Date.now() - daysAgo * 86400000),
      });
      await app.models.LatencyHistory.bulkCreate([at(1, 'A', 5), at(1, 'B', 90000), at(2, 'A', 5), at(30, 'A', 5)]);
      const { body } = await app.anonymous.get('/api/latency/history/7days');
      assert.deepEqual(body.map((d) => [d.ON, d.OFF]), [[1, 0], [1, 1]]);
      assert.match(body[0].date, /^\d{4}-\d{2}-\d{2}$/);
    });
  });

  describe('upstream relays', () => {
    test('SLMON, QC data and latency detail', async () => {
      const slmon = (await app.anonymous.get('/api/dashboard/slmon/laststatus')).body;
      assert.deepEqual(slmon.features, SLMON_FEED.features);
      assert.equal(slmon.stale, false); // see slmon.test.js for the caching rules
      assert.equal((await app.anonymous.get('/api/qc/public/summary/2026-01-01')).status, 200);
      for (const url of ['/api/qc/summary/2026-01-01', '/api/qc/summary/2026-01-01/AAI', '/api/qc/summary/7days/AAI',
        '/api/qc/data/detail/AAI/2026-01-01', '/api/qc/data/detail/7days/AAI', '/api/qc/site/detail/AAI',
        '/api/metadata/latency/AAI/SHZ']) {
        assert.equal((await app.staff.get(url)).status, 200, url);
      }
    });

    test('images', async () => {
      for (const [client, url] of [
        [app.anonymous, '/api/image/public/data/psd/2026-01-01/AAI/SHZ'],
        [app.staff, '/api/qc/data/signal/2026-01-01/AAI/SHZ'],
        [app.staff, '/api/signal/data/signal/2026-01-01/AAI/SHZ'],
      ]) {
        const res = await client.get(url);
        assert.equal(res.status, 200, url);
        assert.deepEqual(res.buffer, PNG);
      }
    });

    test('a ttl must be a positive number for anonymous callers', async () => {
      assert.equal((await app.anonymous.get('/api/qc/public/summary/2026-01-01?ttl=-1')).status, 400);
    });
  });
});
