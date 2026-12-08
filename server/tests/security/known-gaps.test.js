// Open findings from docs/security-performance-review.md, written as the behaviour wanted.
// See docs/next-fixes.md for the order to work in.
// `todo` tests are reported but do not fail the run. When you fix one, move it next to the other
// tests of its feature and remove its `todo` option.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../helpers/app.js';
import { USERS, PASSWORD } from '../helpers/database.js';

describe('open security findings', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.stop());

  test('S7: short passwords are refused', { todo: 'S7' }, async () => {
    const res = await app.admin.post('/api/register/public/register', {
      json: { username: 'short', email: 'short@example.test', password: 'abcd1234' },
    });
    assert.equal(res.status, 400);
  });

  test('S7: the session cookie is only sent over HTTPS', { todo: 'S7' }, async () => {
    const res = await app.anonymous.post('/api/user/login', { json: { identifier: USERS.staff, password: PASSWORD } });
    assert.match(res.headers.get('set-cookie'), /; Secure/);
  });

  test('S11: anonymous callers cannot set the cache lifetime', { todo: 'S11' }, async () => {
    assert.equal((await app.anonymous.get('/api/qc/public/summary/2026-01-01?ttl=999999999')).status, 400);
  });

  test('S12: database error text is not sent to clients', { todo: 'S12' }, async () => {
    const res = await app.editor.put('/api/stasiun/AAI', { json: { net: 'TOOLONG' } });
    assert.doesNotMatch(res.buffer.toString(), /column/);
  });
});
