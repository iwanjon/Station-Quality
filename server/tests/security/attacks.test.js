// Hostile input. IDs S1 to S5 refer to docs/security-performance-review.md.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { startApp, fileForm } from '../helpers/app.js';
import { PNG } from '../helpers/upstream.js';
import { SERVER_DIR } from '../helpers/setup.js';
import { PASSWORD, USERS } from '../helpers/database.js';

const SQL = ["' OR '1'='1", "'; DROP TABLE stasiun; --", '" OR 1=1 #', '%', '_', '1 UNION SELECT password_hash FROM users'];

describe('hostile input', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.stop());

  describe('SQL injection', () => {
    test('login', async () => {
      for (const text of SQL) {
        for (const json of [{ identifier: text, password: PASSWORD }, { identifier: USERS.admin, password: text }]) {
          assert.equal((await app.anonymous.post('/api/user/login', { json })).status, 401, text);
        }
      }
    });

    test('query and path values are only data', async () => {
      const stations = await app.models.Stasiun.count();
      for (const text of SQL) {
        const q = encodeURIComponent(text);
        assert.equal((await app.staff.get(`/api/stasiun/bycode?code=${q}`)).status, 404, text);
        assert.deepEqual((await app.staff.get(`/api/station-history/bycode?code=${q}`)).body.data, [], text);
        assert.equal((await app.staff.get(`/api/stasiun/${q}/documents`)).status, 404, text);
        assert.equal((await app.editor.put(`/api/stasiun/${q}`, { json: { lokasi: 'x' } })).status, 404, text);
        for (const url of [`/api/station-history/station/${q}`, `/api/station-history/${q}/response`]) {
          const res = await app.staff.get(url);
          assert.deepEqual(res.body.data ?? [], [], url);
        }
      }
      assert.equal(await app.models.Stasiun.count(), stations);
    });

    test('stored text stays text', async () => {
      for (const text of SQL) {
        const res = await app.editor.put('/api/stasiun/AAI', { json: { lokasi: text, jaringan: text } });
        assert.equal(res.body.data.lokasi, text);
        assert.equal(res.body.data.jaringan, text);
      }
    });

    test('S2: request keys never become column names', async () => {
      const attack = { 'lokasi = (SELECT password_hash FROM users LIMIT 1), net': 'IA' };
      assert.equal((await app.editor.put('/api/stasiun/AAI', { json: attack })).status, 400);
      assert.equal((await app.editor.put('/api/stasiun/AAI', { json: { password_hash: 'x' } })).status, 400);
    });
  });

  describe('operator injection: arrays and objects instead of values', () => {
    test('login', async () => {
      for (const identifier of [[USERS.admin], { username: USERS.admin }, { $ne: null }]) {
        const res = await app.anonymous.post('/api/user/login', { json: { identifier, password: PASSWORD } });
        assert.equal(res.status, 400);
      }
    });

    test('query strings cannot ask for several rows', async () => {
      for (const url of ['/api/stasiun/bycode?code=AAI&code=ABJI', '/api/station-history/bycode?code[]=AAI&code[]=ABJI']) {
        const res = await app.staff.get(url);
        assert.ok([400, 404].includes(res.status) || res.body.data?.length === 0, url);
      }
    });

    test('registration and role links', async () => {
      const register = await app.admin.post('/api/register/public/register', {
        json: { username: ['a', 'b'], email: 'x@example.test', password: 'abcd' },
      });
      assert.equal(register.status, 400);
      const links = await app.models.RolePermission.count();
      await app.admin.delete('/api/rabc/roles/permissions', { json: { role_id: [1, 2, 100], permission_id: [1, 2, 3] } });
      assert.equal(await app.models.RolePermission.count(), links);
    });
  });

  test('passwords and hashes are never sent back', async () => {
    const responses = [
      await app.anonymous.post('/api/user/login', { json: { identifier: USERS.admin, password: PASSWORD } }),
      await app.admin.post('/api/register/public/registerBulk', {
        json: [{ username: USERS.staff, email: 'n@example.test', password: 'abcd', upt_id: 1 }],
      }),
      await app.anonymous.get('/api/stasiun/public'),
    ];
    for (const res of responses) assert.doesNotMatch(res.buffer.toString(), /\$2[aby]\$|"password_hash"/);
  });

  describe('S3: file paths', () => {
    test('photo delete only removes the station’s own uploads', async () => {
      const target = path.join(SERVER_DIR, 'package.json');
      for (const photoPath of ['/uploads/../../package.json', '../package.json', '/uploads/..\\..\\package.json', target]) {
        const res = await app.editor.delete('/api/stasiun/AAI/photo', { json: { photoPath } });
        assert.ok([400, 404].includes(res.status), photoPath);
      }
      await app.models.Stasiun.update({ photo_shelter: '/uploads/../../package.json' }, { where: { kode_stasiun: 'ABJI' } });
      await app.editor.delete('/api/stasiun/ABJI/photo', { json: { photoPath: '/uploads/../../package.json' } });
      assert.ok(fs.existsSync(target));
    });

    test('a stored document path outside the storage folder is not served', async () => {
      const station = await app.models.Stasiun.findOne({ where: { kode_stasiun: 'AAI' }, raw: true });
      const row = await app.models.Document.create({ stasiun_id: station.stasiun_id, file_name: 'x.txt', file_path: '../package.json' });
      const res = await app.staff.get(`/api/stasiun/AAI/documents/${row.document_id}/download`);
      assert.equal(res.status, 500);
      assert.doesNotMatch(res.buffer.toString(), /dependencies/);
    });
  });

  describe('S4: requests to the upstream API', () => {
    const attacks = ['..%2F..%2Fadmin', 'AAI%3Fx%3D1', 'a%2Fb', 'x%23y', 'A'.repeat(40)];

    test('forged path parts never leave the server', async () => {
      app.upstream.requests.length = 0;
      for (const bad of attacks) {
        for (const url of [`/api/image/public/data/psd/2026-01-01/${bad}/SHZ`, `/api/image/public/data/psd/2026-01-01/AAI/${bad}`,
          `/api/qc/public/summary/${bad}`]) {
          assert.equal((await app.anonymous.get(url)).status, 400, url);
        }
        for (const url of [`/api/qc/site/detail/${bad}`, `/api/availability/${bad}`, `/api/metadata/latency/${bad}/SHZ`,
          `/api/signal/data/signal/2026-01-01/${bad}/SHZ`]) {
          assert.equal((await app.staff.get(url)).status, 400, url);
        }
      }
      assert.deepEqual(app.upstream.requests, []);
    });
  });

  describe('S5: uploads', () => {
    const upload = (name, content, type = 'image/png') =>
      app.editor.post('/api/stasiun/AAI/upload-photo', { form: fileForm('photo', name, type, content) });

    test('pages and scripts disguised as images are refused', async () => {
      for (const [name, content] of [['x.html', '<script>alert(1)</script>'], ['x.svg', '<svg onload="alert(1)"/>'], ['x.png', 'MZ']]) {
        assert.equal((await upload(name, content)).status, 400, name);
      }
    });

    test('an image keeps no dangerous extension and is served sandboxed', async () => {
      const { photoPath } = (await upload('page.html', PNG)).body.data;
      try {
        assert.match(photoPath, /\.png$/);
        const served = await app.anonymous.get(photoPath);
        assert.equal(served.headers.get('content-type'), 'image/png');
        assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
        assert.match(served.headers.get('content-security-policy'), /sandbox/);
      } finally {
        await app.editor.delete('/api/stasiun/AAI/photo', { json: { photoPath } });
      }
    });

    test('oversized files are refused', async () => {
      const res = await upload('big.png', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]));
      assert.equal(res.status, 500);
    });
  });

  test('malformed JSON does not crash the server', async () => {
    const res = await app.anonymous.post('/api/user/login', { json: '{"identifier":' });
    assert.ok(res.status >= 400);
    assert.equal((await app.anonymous.get('/api/stasiun/public/recent-updates')).status, 200);
  });
});
