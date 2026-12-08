// The SLMON last status: reuse of a fresh copy, one shared request, and the old copy when SLMON fails.
import { describe, test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../helpers/app.js';
import { SLMON_FEED } from '../helpers/upstream.js';

describe('SLMON last status', () => {
  let app;
  let resetSlmonCache;
  let now; // the clock of the cache, moved by hand

  before(async () => {
    app = await startApp();
    ({ resetSlmonCache } = await import('../../services/externalApi.js'));
  });
  beforeEach(() => {
    now = 1_000_000;
    resetSlmonCache(() => now);
    app.upstream.requests.length = 0;
    app.upstream.override = null;
    app.upstream.delay = 0;
  });
  after(() => app.stop());

  const get = () => app.anonymous.get('/api/dashboard/slmon/laststatus');
  const slmonRequests = () => app.upstream.requests.filter((r) => r.url === '/slmon').length;
  const failing = () => {
    app.upstream.override = (req, url) => (url.pathname === '/slmon' ? [500, { error: 'down' }] : undefined);
  };

  test('answers with the feed, fresh', async () => {
    const res = await get();
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.features, SLMON_FEED.features);
    assert.equal(res.body.stale, false);
    assert.equal(res.body.age_seconds, 0);
  });

  test('a copy younger than 30 seconds is reused; an older one is fetched again', async () => {
    await get();
    now += 10_000;
    const reused = await get();
    assert.equal(slmonRequests(), 1);
    assert.equal(reused.body.age_seconds, 10);
    assert.equal(reused.body.stale, false);

    now += 25_000; // 35 s after the first copy
    const refreshed = await get();
    assert.equal(slmonRequests(), 2);
    assert.equal(refreshed.body.age_seconds, 0);
  });

  test('visitors who arrive together share one request', async () => {
    app.upstream.delay = 200;
    const answers = await Promise.all([get(), get(), get()]);
    assert.equal(slmonRequests(), 1);
    assert.ok(answers.every((res) => res.status === 200 && res.body.stale === false));
  });

  test('when SLMON fails, the last good copy is served as stale, with its age', async () => {
    await get();
    failing();
    now += 45_000;
    const res = await get();
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.features, SLMON_FEED.features);
    assert.equal(res.body.stale, true);
    assert.equal(res.body.age_seconds, 45);
  });

  test('an answer without a feature list counts as a failure', async () => {
    await get();
    app.upstream.override = (req, url) => (url.pathname === '/slmon' ? [200, { message: 'maintenance' }] : undefined);
    now += 60_000;
    const res = await get();
    assert.equal(res.body.stale, true);
    assert.deepEqual(res.body.features, SLMON_FEED.features);
  });

  test('without any good copy a failure is an error', async () => {
    failing();
    assert.equal((await get()).status, 500);
  });

  test('it recovers: the next good answer is fresh again', async () => {
    await get();
    failing();
    now += 60_000;
    assert.equal((await get()).body.stale, true);
    app.upstream.override = null;
    const res = await get(); // the stale answer left no fresh copy, so SLMON is asked again
    assert.equal(res.body.stale, false);
    assert.equal(res.body.age_seconds, 0);
  });
});
