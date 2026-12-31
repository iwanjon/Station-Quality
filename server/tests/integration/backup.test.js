// Backup copies of upstream answers (services/upstreamBackup.js): served during the scheduled
// window, when the upstream fails, and when it has no data for the day asked. Redis does not run
// in tests, so every copy here comes from the backup files (a fresh folder per test).
import { describe, test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { startApp } from '../helpers/app.js';

const DAY = '2026-12-30';
// 10:00 in Jakarta on 31 December: outside the window, and DAY is "yesterday".
const MORNING = Date.parse('2026-12-31T03:00:00Z');
// 02:00 in Jakarta: inside 23:00-08:00.
const NIGHT = Date.parse('2026-12-30T19:00:00Z');

describe('upstream backup', () => {
  let app;
  let configureBackup;
  let parseWindow;
  let now;
  let dir; // backup files of the current test
  const folders = [];

  const enable = (overrides = {}) =>
    configureBackup({ enabled: true, window: '23:00-08:00', timeZone: 'Asia/Jakarta', lookbackDays: 7, keepDays: 14, dir, ...overrides }, () => now);

  before(async () => {
    app = await startApp();
    ({ configureBackup, parseWindow } = await import('../../services/upstreamBackup.js'));
  });
  beforeEach(() => {
    now = MORNING;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upstream-backup-test-'));
    folders.push(dir);
    enable();
    app.upstream.requests.length = 0;
    app.upstream.override = null;
  });
  after(async () => {
    configureBackup({ enabled: false });
    for (const folder of folders) fs.rmSync(folder, { recursive: true, force: true });
    await app.stop();
  });

  const summary = (date = DAY) => app.anonymous.get(`/api/qc/public/summary/${date}`);
  const summaryRequests = () => app.upstream.requests.filter((r) => r.url.includes('/qc/data/summary/')).length;
  const source = (res) => ({
    source: res.headers.get('x-data-source'),
    reason: res.headers.get('x-data-reason'),
    dataDate: res.headers.get('x-data-date'),
    requestedDate: res.headers.get('x-data-requested-date'),
  });
  const summaryFails = (status, body = { detail: 'down' }) => {
    app.upstream.override = (req, url) => (url.pathname.startsWith('/api/qc/data/summary/') ? [status, body] : undefined);
  };

  test('parses the window setting', () => {
    assert.deepEqual(parseWindow('23:00-08:00'), { start: 1380, end: 480 });
    assert.deepEqual(parseWindow('1:30 - 4:00'), { start: 90, end: 240 });
    for (const bad of ['', '23-08', '24:00-08:00', '10:00-10:00', '10:61-11:00']) assert.equal(parseWindow(bad), null);
  });

  test('switched off: answers as before, and says it is live', async () => {
    configureBackup({ enabled: false });
    const res = await summary();
    assert.equal(res.status, 200);
    assert.equal(source(res).source, 'live');
    summaryFails(500);
    assert.equal((await summary()).status, 500);
  });

  test('a live answer is kept and served as backup when the upstream fails', async () => {
    const live = await summary();
    assert.deepEqual(source(live), { source: 'live', reason: null, dataDate: null, requestedDate: null });

    summaryFails(500);
    const res = await summary();
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, live.body);
    assert.deepEqual(source(res), { source: 'backup', reason: 'upstream_down', dataDate: DAY, requestedDate: DAY });
    assert.ok(res.headers.get('x-data-saved-at'));
  });

  test('after a failure the upstream is left alone for a while', async () => {
    await summary();
    summaryFails(500);
    await summary();
    const asked = summaryRequests();
    const res = await summary();
    assert.equal(source(res).reason, 'upstream_down');
    assert.equal(summaryRequests(), asked);

    now += 121_000; // past UPSTREAM_BACKUP_RETRY_SECONDS
    app.upstream.override = null;
    assert.equal(source(await summary()).source, 'live');
  });

  test('during the window the backup is served without asking the upstream', async () => {
    await summary();
    now = NIGHT;
    app.upstream.requests.length = 0;
    const res = await summary();
    assert.equal(res.status, 200);
    assert.equal(summaryRequests(), 0);
    assert.equal(source(res).reason, 'window');
    assert.equal(res.headers.get('x-data-window'), '23:00-08:00 Asia/Jakarta');
  });

  test('during the window, without a backup, the upstream is still asked', async () => {
    now = NIGHT;
    const res = await summary();
    assert.equal(res.status, 200);
    assert.equal(source(res).source, 'live');
  });

  test('the window can be left empty: only failures use the backup', async () => {
    enable({ window: '' });
    await summary();
    now = NIGHT;
    assert.equal(source(await summary()).source, 'live');
  });

  test('no data for yesterday yet: the latest earlier day the upstream has is shown', async () => {
    app.upstream.override = (req, url) => {
      if (!url.pathname.startsWith('/api/qc/data/summary/')) return undefined;
      return url.pathname.endsWith('/2026-12-27') ? [200, [{ code: 'AAI', result: 'Baik' }]] : [404, { detail: 'No data' }];
    };
    const res = await summary();
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, [{ code: 'AAI', result: 'Baik' }]);
    assert.deepEqual(source(res), { source: 'backup', reason: 'no_data', dataDate: '2026-12-27', requestedDate: DAY });

    // Remembered: the next visit does not ask the upstream about the missing days again.
    const asked = summaryRequests();
    assert.equal(source(await summary()).dataDate, '2026-12-27');
    assert.equal(summaryRequests(), asked);
  });

  test('an old date without data is not replaced by a different day', async () => {
    summaryFails(404, { detail: 'No data' });
    assert.equal((await summary('2025-03-01')).status, 500);
  });

  test('no backup and a failing upstream: the same error as before', async () => {
    summaryFails(500);
    assert.equal((await summary()).status, 500);
  });

  test('all-station availability for one day falls back, and says so in the body', async () => {
    const url = `/api/availability/public?start_date=${DAY}&end_date=${DAY}`;
    const live = await app.anonymous.get(url);
    assert.equal(live.status, 200);
    assert.equal(live.body.data_source.source, 'live');
    assert.equal(live.body.cached, false);

    app.upstream.override = (req, u) => (u.pathname === '/api/qc/data/availability/' ? [500, { error: 'down' }] : undefined);
    const res = await app.anonymous.get(url);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, live.body.data);
    assert.equal(res.body.cached, false);
    assert.equal(res.body.data_source.source, 'backup');
    assert.equal(res.body.data_source.reason, 'upstream_down');
    assert.equal(res.body.data_source.dataDate, DAY);
    assert.equal(res.headers.get('x-data-source'), 'backup');
  });

  test('a range of months falls back only to a backup of that same range', async () => {
    const range = 'start_date=2026-11-01&end_date=2026-12-31';
    await app.staff.get(`/api/availability?${range}`);
    app.upstream.override = (req, u) => (u.pathname === '/api/qc/data/availability/' ? [500, { error: 'down' }] : undefined);
    assert.equal((await app.staff.get(`/api/availability?${range}`)).body.data_source.source, 'backup');
    assert.equal((await app.staff.get('/api/availability?start_date=2026-10-01&end_date=2026-12-31')).status, 500);
  });

  test('copies are files that survive a restart, and nothing is kept in memory', async () => {
    const live = await summary();
    const file = path.join(dir, 'qc-summary', `${DAY}.json`);
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(stored.body, live.body);
    assert.equal(stored.dataDate, DAY);

    enable(); // as after a restart: the process remembers nothing
    summaryFails(500);
    assert.equal(source(await summary()).source, 'backup');

    fs.rmSync(file); // without the file there is no copy left anywhere
    enable();
    assert.equal((await summary()).status, 500);
  });

  test('files older than KEEP_DAYS are not used and are deleted', async () => {
    await summary();
    const file = path.join(dir, 'qc-summary', `${DAY}.json`);
    now += 15 * 86_400_000;
    summaryFails(500);
    assert.equal((await summary(DAY)).status, 500, 'too old to serve');

    const old = new Date(Date.now() - 20 * 86_400_000);
    fs.utimesSync(file, old, old);
    app.upstream.override = null;
    now = Date.now(); // a real save prunes by the files' real age
    enable();
    await summary('2026-12-29');
    assert.equal(fs.existsSync(file), false);
  });

  test('a station code that is not a plain name is never used as a file name', async () => {
    const { saveBackup, getBackup } = await import('../../services/upstreamBackup.js');
    await saveBackup('qc-site', '../../evil', [{ code: 'x' }]);
    assert.equal(fs.readdirSync(dir).length, 0);
    assert.equal(await getBackup('qc-site', '../../evil'), null);
  });

  const allFail = () => {
    app.upstream.override = (req, u) => (u.pathname.startsWith('/api/') ? [500, { error: 'down' }] : undefined);
  };

  test('QC detail falls back only to its own station and day', async () => {
    const live = await app.staff.get(`/api/qc/data/detail/AAI/${DAY}`);
    assert.equal(source(live).source, 'live');
    allFail();
    const res = await app.staff.get(`/api/qc/data/detail/AAI/${DAY}`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, live.body);
    assert.deepEqual(source(res), { source: 'backup', reason: 'upstream_down', dataDate: DAY, requestedDate: DAY });
    // Another day or station never stands in, even during the window.
    now = NIGHT;
    assert.equal((await app.staff.get('/api/qc/data/detail/AAI/2026-12-31')).status, 500);
    assert.equal((await app.staff.get(`/api/qc/data/detail/ABJI/${DAY}`)).status, 500);
  });

  test('the 7-day endpoints are built from the backup of each day', async () => {
    const summary7 = await app.staff.get('/api/qc/summary/7days/AAI');
    const detail7 = await app.staff.get('/api/qc/data/detail/7days/AAI');
    assert.equal(source(summary7).source, 'live');
    assert.equal(summary7.body.length, 7);
    assert.equal(detail7.body.length, 7);

    now = NIGHT; // the window: no upstream request, each day from its own copy
    app.upstream.requests.length = 0;
    const nightSummary = await app.staff.get('/api/qc/summary/7days/AAI');
    const nightDetail = await app.staff.get('/api/qc/data/detail/7days/AAI');
    assert.equal(app.upstream.requests.length, 0);
    assert.deepEqual(nightSummary.body.map((d) => d.status), summary7.body.map((d) => d.status));
    assert.deepEqual(nightDetail.body, detail7.body);
    assert.equal(source(nightSummary).source, 'backup');
    assert.equal(source(nightDetail).reason, 'window');
  });

  test('warm-up: keeps what the pages ask for at night', async () => {
    const { warmUpBackups } = await import('../../services/backupWarmup.js');
    const report = await warmUpBackups({ concurrency: 2 });
    assert.deepEqual(report.failed, []);
    for (const label of ['qc-summary 2026-12-30', 'qc-summary 2026-12-31', 'availability-day 2026-12-30',
      'availability-range 2026-11-01:2026-12-31', 'availability-range 2026-12-01:2027-01-31', 'qc-site AAI']) {
      assert.ok(report.saved.includes(label), label);
    }

    // 00:30 on 1 January in Jakarta: the window, nobody opened anything, the copies are there.
    now = Date.parse('2026-12-31T17:30:00Z');
    app.upstream.requests.length = 0;
    const night = await summary('2026-12-31');
    assert.deepEqual(source(night), { source: 'backup', reason: 'window', dataDate: '2026-12-31', requestedDate: '2026-12-31' });
    const range = await app.staff.get('/api/availability?start_date=2026-12-01&end_date=2027-01-31');
    assert.equal(range.body.data_source.source, 'backup');
    assert.equal(source(await app.staff.get('/api/qc/site/detail/AAI')).source, 'backup');
    assert.equal(app.upstream.requests.length, 0);
  });

  test('warm-up: a failing upstream is reported, not thrown, and stops early', async () => {
    const { warmUpBackups } = await import('../../services/backupWarmup.js');
    allFail();
    const report = await warmUpBackups({ concurrency: 1 });
    assert.equal(report.saved.length, 0);
    assert.match(report.failed.at(-1), /^stopped: the QC API is not answering/);
    assert.equal(app.upstream.requests.length, 1); // one request, not one per station
    configureBackup({ enabled: false });
    assert.equal(await warmUpBackups(), null);
  });

  test('warm-up times and the default availability range', async () => {
    const { warmupSchedules, defaultAvailabilityRange } = await import('../../services/backupWarmup.js');
    assert.deepEqual(warmupSchedules('22:30, 08:05'), ['30 22 * * *', '5 8 * * *']);
    assert.deepEqual(warmupSchedules('off'), []);
    assert.deepEqual(warmupSchedules('25:00,x'), []);
    assert.deepEqual(defaultAvailabilityRange('2027-01-15'), { start_date: '2026-12-01', end_date: '2027-01-31' });
    assert.deepEqual(defaultAvailabilityRange('2028-03-01'), { start_date: '2028-02-01', end_date: '2028-03-31' });
  });

  test('site detail falls back to its backup', async () => {
    const live = await app.staff.get('/api/qc/site/detail/AAI');
    app.upstream.override = (req, u) => (u.pathname.startsWith('/api/qc/site/detail/') ? [500, { error: 'down' }] : undefined);
    const res = await app.staff.get('/api/qc/site/detail/AAI');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, live.body);
    assert.equal(source(res).source, 'backup');
  });
});
