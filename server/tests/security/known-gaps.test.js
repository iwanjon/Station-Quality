// Open findings from docs/security-performance-review.md, written as the behaviour wanted.
// `todo` tests are reported but do not fail the run. When you fix one, remove its `todo` option.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, fileForm } from '../helpers/app.js';
import { PASSWORD, USERS } from '../helpers/database.js';

describe('open security findings', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.stop());

  test('S6: staff without a permission cannot import stations', { todo: 'S6' }, async () => {
    const res = await app.staff.post('/api/stasiun/import-csv', { form: fileForm('csvFile', 'a.csv', 'text/csv', 'x') });
    assert.equal(res.status, 403);
  });

  test('S7: a token stops working after logout', { todo: 'S7' }, async () => {
    const session = await app.login(USERS.staff);
    await session.post('/api/user/logout');
    assert.equal((await session.get('/api/stasiun/codes')).status, 401);
  });

  test('S7: a disabled account loses access', { todo: 'S7' }, async () => {
    const session = await app.login(USERS.editor);
    await app.models.User.update({ is_active: 0 }, { where: { username: USERS.editor } });
    assert.equal((await session.get('/api/stasiun/codes')).status, 401);
  });

  test('S7: repeated wrong passwords are slowed down', { todo: 'S7' }, async () => {
    const statuses = [];
    for (let i = 0; i < 20; i++) {
      const json = { identifier: USERS.staff, password: `${PASSWORD}-wrong` };
      statuses.push((await app.anonymous.post('/api/user/login', { json })).status);
    }
    assert.ok(statuses.includes(429));
  });

  test('S11: anonymous callers cannot set the cache lifetime', { todo: 'S11' }, async () => {
    assert.equal((await app.anonymous.get('/api/qc/public/summary/2026-01-01?ttl=999999999')).status, 400);
  });

  test('S12: database error text is not sent to clients', { todo: 'S12' }, async () => {
    const res = await app.editor.put('/api/stasiun/AAI', { json: { net: 'TOOLONG' } });
    assert.doesNotMatch(res.buffer.toString(), /column/);
  });

  test('S12: security headers are set', { todo: 'S12' }, async () => {
    const res = await app.anonymous.get('/api/stasiun/public/recent-updates');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });
});
