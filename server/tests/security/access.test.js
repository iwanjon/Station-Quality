// Who may call what. A new route fails the first test until it is listed here.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { startApp } from '../helpers/app.js';
import { SERVER_DIR } from '../helpers/setup.js';
import { USERS, EDITOR_PERMISSIONS } from '../helpers/database.js';

// Routes that need a permission, with the permission each one asks for.
const PERMISSION_ROUTES = {
  'PUT /api/stasiun/:code': 'station:update',
  'POST /api/stasiun/import-csv': 'station:import',
  'POST /api/stasiun/:code/upload-photo': 'station_photo:upload',
  'DELETE /api/stasiun/:code/photo': 'station_photo:delete',
  'POST /api/stasiun/:code/documents': 'station_document:upload',
  'PATCH /api/stasiun/:code/documents/:documentId': 'station_document:update',
  'DELETE /api/stasiun/:code/documents/:documentId': 'station_document:delete',
  'PUT /api/station-history/station/:id': 'station_history:update',
};

const ACCESS = {
  anonymous: [
    'POST /api/user/login', 'POST /api/user/logout',
    'GET /api/stasiun/public', 'GET /api/stasiun/public/sensor', 'GET /api/stasiun/public/active',
    'GET /api/stasiun/public/recent-updates', 'GET /api/history/public',
    'GET /api/image/public/data/psd/:date_str/:code/:channel',
    'GET /api/image/public/data/signal/:date_str/:code/:channel',
    'GET /api/qc/public/summary/:date', 'GET /api/dashboard/slmon/laststatus',
    'GET /api/latency/history/7days', 'GET /api/availability/public',
  ],
  signedIn: [
    'GET /api/account/me',
    'GET /api/qc/site/detail/:code', 'GET /api/qc/summary/7days/:stationCode',
    'GET /api/qc/data/detail/7days/:stationId', 'GET /api/qc/data/detail/:stationId/:date',
    'GET /api/qc/summary/:date', 'GET /api/qc/summary/:date/:code',
    'GET /api/qc/data/psd/:date_str/:code/:channel', 'GET /api/qc/data/signal/:date_str/:code/:channel',
    'GET /api/stasiun', 'GET /api/stasiun/codes', 'GET /api/stasiun/foreign-key-options',
    'GET /api/stasiun/bycode', 'GET /api/stasiun/recent-updates',
    'GET /api/stasiun/:code/documents', 'GET /api/stasiun/:code/documents/:documentId/download',
    'GET /api/station-history', 'GET /api/station-history/bycode', 'GET /api/station-history/station/:id',
    'GET /api/station-history/:id/response', 'GET /api/station-history/metadata/:code/:format',
    'GET /api/availability', 'GET /api/availability/:stationCode',
    'GET /api/signal/data/signal/:date/:code/:channel', 'GET /api/metadata/latency/:sta_code/:channel',
  ],
  permission: Object.keys(PERMISSION_ROUTES),
  administrator: [
    'POST /api/register/public/register', 'POST /api/register/public/registerBulk',
    'GET /api/rabc/permissions', 'POST /api/rabc/permissions', 'PUT /api/rabc/permissions/:id',
    'DELETE /api/rabc/permissions/:id', 'GET /api/rabc/roles', 'POST /api/rabc/roles', 'PUT /api/rabc/roles/:id',
    'DELETE /api/rabc/roles/:id', 'POST /api/rabc/roles/permissions', 'DELETE /api/rabc/roles/permissions',
  ],
};

/** Every route, read from app.js and the router files. */
const declaredRoutes = () => {
  const read = (file) => fs.readFileSync(path.join(SERVER_DIR, file), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const app = read('app.js');
  const files = Object.fromEntries(
    [...app.matchAll(/import (\w+) from '\.\/(routes\/[\w.]+)';/g)].map(([, name, file]) => [name, file])
  );
  return [...app.matchAll(/app\.use\('([^']+)',(?:\s*\w+,)?\s*(\w+)\);/g)]
    .filter(([, , name]) => files[name])
    .flatMap(([, prefix, name]) =>
      [...read(files[name]).matchAll(/router\.(get|post|put|patch|delete)\('([^']*)'/g)].map(
        ([, method, route]) => `${method.toUpperCase()} ${prefix}${route === '/' ? '' : route}`
      ));
};

const SAMPLE = { date: '2026-01-01', date_str: '2026-01-01', code: 'AAI', stationCode: 'AAI', stationId: 'AAI', sta_code: 'AAI', channel: 'SHZ', id: '999999', documentId: '999999' };
const concrete = (route) => {
  const [method, url] = route.split(' ');
  return [method.toLowerCase(), url.replace(/:(\w+)/g, (_, name) => SAMPLE[name])];
};

describe('access control', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.stop());

  const call = (client, route) => {
    const [method, url] = concrete(route);
    return client[method](url, method === 'get' ? {} : { json: {} });
  };

  test('every route is listed with its access level', () => {
    assert.deepEqual(declaredRoutes().sort(), Object.values(ACCESS).flat().sort());
  });

  test('anonymous routes need no session', async () => {
    for (const route of ACCESS.anonymous) {
      const res = await call(app.anonymous, route);
      assert.notEqual(res.status, 403, route);
      if (route !== 'POST /api/user/login') assert.notEqual(res.status, 401, route);
    }
  });

  test('every other route refuses anonymous callers', async () => {
    for (const route of [...ACCESS.signedIn, ...ACCESS.permission, ...ACCESS.administrator]) {
      assert.equal((await call(app.anonymous, route)).status, 401, route);
    }
  });

  test('unknown paths also need a session', async () => {
    assert.equal((await app.anonymous.get('/api/anything')).status, 401);
  });

  test('permission routes refuse staff', async () => {
    for (const route of ACCESS.permission) assert.equal((await call(app.staff, route)).status, 403, route);
  });

  test('each permission opens its own route and no other', async () => {
    const { Permission, RolePermission } = app.models;
    for (const name of EDITOR_PERMISSIONS) {
      await RolePermission.destroy({ where: { role_id: 2 } });
      const { permission_id } = await Permission.findOne({ where: { permission_name: name }, raw: true });
      await RolePermission.create({ role_id: 2, permission_id });
      for (const [route, needed] of Object.entries(PERMISSION_ROUTES)) {
        const { status } = await call(app.staff, route);
        if (needed === name) assert.notEqual(status, 403, `${name} should open ${route}`);
        else assert.equal(status, 403, `${name} must not open ${route}`);
      }
    }
    await RolePermission.destroy({ where: { role_id: 2 } });
  });

  test('administrators pass every permission check', async () => {
    for (const route of ACCESS.permission) assert.notEqual((await call(app.admin, route)).status, 403, route);
  });

  test('administrator routes refuse staff and other roles', async () => {
    for (const route of ACCESS.administrator) {
      for (const client of [app.staff, app.editor]) assert.equal((await call(client, route)).status, 403, route);
    }
  });

  test('a demoted or disabled administrator loses access at once', async () => {
    const admin = await app.login(USERS.admin);
    assert.equal((await admin.get('/api/rabc/roles')).status, 200);
    await app.models.User.update({ role_id: 2 }, { where: { username: USERS.admin } });
    assert.equal((await admin.get('/api/rabc/roles')).status, 403);
    await app.models.User.update({ role_id: 1, is_active: 0 }, { where: { username: USERS.admin } });
    assert.equal((await admin.get('/api/rabc/roles')).status, 401);
    await app.models.User.update({ is_active: 1 }, { where: { username: USERS.admin } });
  });

  describe('session tokens', () => {
    const withToken = (token) => app.client(`token=${token}`).get('/api/stasiun/codes');
    const payload = { userId: 1, roleId: 1 };

    test('tampered, foreign, unsigned and expired tokens are refused', async () => {
      const [, token] = app.staff.cookie.split('=');
      const unsigned = [{ alg: 'none', typ: 'JWT' }, payload]
        .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
      for (const bad of [
        `${token.slice(0, -2)}xx`,
        jwt.sign(payload, 'another-secret'),
        `${unsigned}.`,
        jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: -1 }),
        'nonsense',
      ]) {
        assert.equal((await withToken(bad)).status, 401, bad.slice(0, 30));
      }
    });

    test('the token is not accepted from a header', async () => {
      const [, token] = app.staff.cookie.split('=');
      const res = await app.anonymous.get('/api/stasiun/codes', { headers: { authorization: `Bearer ${token}` } });
      assert.equal(res.status, 401);
    });

    test('the cookie is hidden from scripts and not sent across sites', async () => {
      const res = await app.anonymous.post('/api/user/login', { json: { identifier: USERS.staff, password: 'Passw0rd!test' } });
      const cookie = res.headers.get('set-cookie');
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /SameSite=Lax/);
      assert.match(cookie, /Max-Age=28800/);
    });
  });

  test('other web origins get no cross-origin permission', async () => {
    const from = async (origin) => (await app.anonymous.get('/api/stasiun/public/recent-updates', { headers: { origin } }))
      .headers.get('access-control-allow-origin');
    assert.equal(await from('http://evil.example'), null);
    assert.equal(await from('http://localhost:5173'), 'http://localhost:5173');
  });
});
