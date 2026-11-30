// Sessions (S7), login limits (S7) and security headers (S12).
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { startApp, fileForm } from '../helpers/app.js';
import { PNG } from '../helpers/upstream.js';
import { PASSWORD, USERS } from '../helpers/database.js';

describe('hardening', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.stop());

  const works = (session) => session.get('/api/stasiun/codes');
  const claimsOf = (session) => jwt.decode(session.cookie.split('=')[1]);
  const withClaims = (claims) =>
    app.client(`token=${jwt.sign(claims, process.env.JWT_SECRET)}`);

  describe('sessions', () => {
    test('logout ends that session only, even for a copy of the token', async () => {
      const first = await app.login(USERS.staff);
      const second = await app.login(USERS.staff);
      assert.equal((await first.post('/api/user/logout')).status, 200);
      assert.equal((await works(first)).status, 401);
      assert.equal((await works(second)).status, 200);
    });

    test('logout always succeeds, with or without a usable token', async () => {
      for (const client of [app.anonymous, app.client('token=nonsense')]) {
        assert.equal((await client.post('/api/user/logout')).status, 200);
      }
    });

    test('a foreign token cannot end a session', async () => {
      const session = await app.login(USERS.staff);
      const forged = jwt.sign(claimsOf(session), 'another-secret');
      await app.client(`token=${forged}`).post('/api/user/logout');
      assert.equal((await works(session)).status, 200);
    });

    test('a correctly signed token without a session is refused', async () => {
      const { userId } = claimsOf(app.admin);
      for (const claims of [{ userId }, { userId, sid: 'made-up' }, { userId, sid: ['a', 'b'] }]) {
        assert.equal((await works(withClaims(claims))).status, 401, JSON.stringify(claims));
      }
    });

    test('a session id cannot be used for another user', async () => {
      const { sid } = claimsOf(await app.login(USERS.staff));
      const { userId } = claimsOf(app.admin);
      assert.equal((await works(withClaims({ userId, sid }))).status, 401);
    });

    test('only a hash of the session id is stored', async () => {
      const { sid } = claimsOf(await app.login(USERS.staff));
      assert.equal(await app.models.RefreshToken.count({ where: { token: sid } }), 0);
      const stored = await app.models.RefreshToken.findOne({ raw: true });
      assert.match(stored.token, /^[0-9a-f]{64}$/);
    });

    test('an expired session is refused and removed at the next login', async () => {
      const session = await app.login(USERS.editor);
      const row = { where: { token: createHash('sha256').update(claimsOf(session).sid).digest('hex') } };
      await app.models.RefreshToken.update({ expires_at: new Date(Date.now() - 1000) }, row);
      assert.equal((await works(session)).status, 401);
      assert.equal((await works(app.editor)).status, 200, 'other sessions stay');
      await app.login(USERS.editor);
      assert.equal(await app.models.RefreshToken.count(row), 0);
    });

    test('sessions last eight hours', async () => {
      const { userId } = claimsOf(await app.login(USERS.staff));
      const rows = await app.models.RefreshToken.findAll({ where: { user_id: userId }, raw: true });
      const hours = (Math.max(...rows.map((r) => r.expires_at.getTime())) - Date.now()) / 3600000;
      assert.ok(hours > 7.9 && hours <= 8, `${hours}`);
    });

    test('disabling an account ends its sessions at once', async () => {
      const session = await app.login(USERS.editor);
      await app.models.User.update({ is_active: 0 }, { where: { username: USERS.editor } });
      assert.equal((await works(session)).status, 401);
      await app.models.User.update({ is_active: 1 }, { where: { username: USERS.editor } });
    });

    test('deleting an account ends its sessions at once', async () => {
      await app.models.User.create({
        username: 'leaver', email: 'leaver@example.test', role_id: 2,
        password_hash: (await app.models.User.findOne({ where: { username: USERS.staff }, raw: true })).password_hash,
      });
      const session = await app.login('leaver');
      await app.models.User.destroy({ where: { username: 'leaver' } });
      assert.equal((await works(session)).status, 401);
    });

    test('a role change applies to open sessions', async () => {
      const session = await app.login(USERS.staff);
      assert.equal((await session.get('/api/rabc/roles')).status, 403);
      await app.models.User.update({ role_id: 1 }, { where: { username: USERS.staff } });
      assert.equal((await session.get('/api/rabc/roles')).status, 200);
      await app.models.User.update({ role_id: 2 }, { where: { username: USERS.staff } });
      assert.equal((await session.get('/api/rabc/roles')).status, 403);
    });

    test('a user without a role is refused permission, not an error', async () => {
      const session = await app.login(USERS.editor);
      const { role_id } = await app.models.User.findOne({ where: { username: USERS.editor }, raw: true });
      await app.models.User.update({ role_id: null }, { where: { username: USERS.editor } });
      assert.equal((await works(session)).status, 200);
      assert.equal((await session.put('/api/stasiun/AAI', { json: { lokasi: 'x' } })).status, 403);
      await app.models.User.update({ role_id }, { where: { username: USERS.editor } });
    });
  });

  describe('security headers', () => {
    const headersOf = async (url, client = app.anonymous) => (await client.get(url)).headers;

    test('are on answers and errors alike', async () => {
      for (const url of ['/api/stasiun/public/recent-updates', '/api/stasiun', '/api/anything']) {
        const headers = await headersOf(url);
        assert.equal(headers.get('x-powered-by'), null, url);
        assert.equal(headers.get('x-content-type-options'), 'nosniff', url);
        assert.equal(headers.get('x-frame-options'), 'DENY', url);
        assert.equal(headers.get('referrer-policy'), 'no-referrer', url);
        assert.match(headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/, url);
        assert.match(headers.get('strict-transport-security'), /max-age=\d+/, url);
        assert.equal(headers.get('cross-origin-resource-policy'), 'same-site', url);
      }
    });

    test('pictures can still be shown by a client on another site', async () => {
      const res = await app.editor.post('/api/stasiun/AAI/upload-photo', {
        form: fileForm('photo', 'a.png', 'image/png', PNG),
      });
      const { photoPath } = res.body.data;
      try {
        const photo = await headersOf(photoPath);
        assert.equal(photo.get('cross-origin-resource-policy'), 'cross-origin');
        assert.match(photo.get('content-security-policy'), /sandbox/);
        const plot = await headersOf('/api/image/public/data/psd/2026-01-01/AAI/SHZ');
        assert.equal(plot.get('cross-origin-resource-policy'), 'cross-origin');
      } finally {
        await app.editor.delete('/api/stasiun/AAI/photo', { json: { photoPath } });
      }
    });

    test('the client may still call the API from its own origin', async () => {
      const res = await app.anonymous.get('/api/stasiun/public/recent-updates', {
        headers: { origin: 'http://localhost:5173' },
      });
      assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173');
      assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
    });
  });

  // Counters live for the whole process, so every test uses its own account and address.
  describe('login limit', () => {
    const attempt = (identifier, password, address) =>
      app.anonymous.post('/api/user/login', {
        json: { identifier, password },
        headers: { 'x-forwarded-for': address },
      });
    const fail = async (times, identifier, address) => {
      for (let i = 0; i < times; i++) {
        assert.equal((await attempt(identifier(i), 'wrong', address(i))).status, 401, `attempt ${i + 1}`);
      }
    };
    const same = (value) => () => value;

    test('ten failures block that account from that address, even with the right password', async () => {
      await fail(10, same(USERS.staff), same('10.0.1.1'));
      const blocked = await attempt(USERS.staff, PASSWORD, '10.0.1.1');
      assert.equal(blocked.status, 429);
      assert.equal(blocked.body.success, false);
      assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    });

    test('other accounts and other addresses are not affected', async () => {
      assert.equal((await attempt(USERS.editor, PASSWORD, '10.0.1.1')).status, 200);
      assert.equal((await attempt(USERS.staff, PASSWORD, '10.0.1.2')).status, 200);
    });

    test('changing case or accents does not avoid the limit', async () => {
      for (const variant of ['TEST_STAFF', 'Test_Stäff']) {
        assert.equal((await attempt(variant, 'wrong', '10.0.1.1')).status, 429, variant);
      }
    });

    test('successful logins are not counted', async () => {
      for (let i = 0; i < 15; i++) assert.equal((await attempt(USERS.editor, PASSWORD, '10.0.2.1')).status, 200);
    });

    test('one address cannot try many accounts', async () => {
      await fail(50, (i) => `guess${i}`, same('10.0.3.1'));
      assert.equal((await attempt('guess-next', 'wrong', '10.0.3.1')).status, 429);
    });

    test('many addresses cannot keep guessing one account', async () => {
      await fail(100, same('victim'), (i) => `10.1.${Math.floor(i / 200)}.${(i % 200) + 1}`);
      assert.equal((await attempt('victim', 'wrong', '10.2.0.1')).status, 429);
    });
  });
});
