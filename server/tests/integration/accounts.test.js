// Login, registration, roles and permissions.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../helpers/app.js';
import { PASSWORD, USERS } from '../helpers/database.js';

describe('accounts', () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(() => app.stop());

  const login = (identifier, password = PASSWORD) =>
    app.anonymous.post('/api/user/login', { json: { identifier, password } });

  describe('login', () => {
    test('works with the username or the e-mail address', async () => {
      for (const id of [USERS.staff, `${USERS.staff}@example.test`]) {
        const res = await login(id);
        assert.equal(res.status, 200);
        assert.deepEqual(Object.keys(res.body.user), ['id', 'username', 'email', 'role_id']);
      }
    });

    test('the session cookie gives access, logout clears it', async () => {
      const res = await login(USERS.staff);
      const session = app.client(res.headers.get('set-cookie').split(';')[0]);
      assert.equal((await session.get('/api/stasiun/codes')).status, 200);
      const out = await session.post('/api/user/logout');
      assert.match(out.headers.get('set-cookie'), /^token=;/);
    });

    test('wrong password, unknown and disabled accounts look the same', async () => {
      const answers = [await login(USERS.staff, 'wrong'), await login('nobody'), await login(USERS.disabled)];
      for (const res of answers) {
        assert.equal(res.status, 401);
        assert.deepEqual(res.body, answers[0].body);
      }
    });

    test('incomplete requests', async () => {
      assert.equal((await app.anonymous.post('/api/user/login', { json: {} })).status, 400);
      assert.equal((await login('', '')).status, 400);
    });
  });

  describe('registration', () => {
    const register = (json, path = 'register') => app.admin.post(`/api/register/public/${path}`, { json });
    const user = (name, extra = {}) => ({ username: name, email: `${name}@example.test`, password: 'abcd', ...extra });

    test('creates a staff account that can log in', async () => {
      const res = await register(user('newbie'));
      assert.equal(res.status, 201);
      const stored = await app.models.User.findByPk(res.body.data.userId, { raw: true });
      assert.equal(stored.role_id, 2);
      assert.match(stored.password_hash, /^\$2[aby]\$10\$/);
      assert.equal((await login('newbie', 'abcd')).status, 200);
    });

    test('refuses duplicates and invalid data', async () => {
      assert.equal((await register(user(USERS.staff))).status, 409);
      assert.equal((await register(user('q', { email: 'nope' }))).status, 400);
      assert.equal((await register(user('q', { password: 'abc' }))).status, 400);
      assert.equal((await register({ username: 'q' })).status, 400);
    });

    test('bulk registration is all or nothing', async () => {
      const ok = await register([user('bulk1', { upt_id: 1 }), user('bulk2', { upt_id: 2 })], 'registerBulk');
      assert.equal(ok.status, 201);
      assert.equal(ok.body.message, '2 users registered successfully');

      const before = await app.models.User.count();
      assert.equal((await register([user('bulk3', { upt_id: 1 }), user('bulk1', { upt_id: 1 })], 'registerBulk')).status, 409);
      assert.equal((await register([user('bulk4', { upt_id: 1 }), user('bulk5', { upt_id: 99999 })], 'registerBulk')).status, 500);
      assert.equal((await register([user('bulk6', { upt_id: 1 }), user('bulk6', { upt_id: 1 })], 'registerBulk')).status, 400);
      assert.equal((await register([], 'registerBulk')).status, 400);
      assert.equal((await register([user('noupt')], 'registerBulk')).status, 400);
      assert.equal(await app.models.User.count(), before);
    });
  });

  for (const [kind, key, idColumn] of [['roles', 'role_name', 'role_id'], ['permissions', 'permission_name', 'permission_id']]) {
    describe(kind, () => {
      const call = (method, path = '', json) => app.admin[method](`/api/rabc/${kind}${path}`, { json });

      test('create, list, update and delete', async () => {
        const created = await call('post', '', { [key]: 'zz-item', description: 'd' });
        assert.equal(created.status, 201);
        const id = created.body.data[idColumn];

        const list = (await call('get')).body.data;
        assert.deepEqual(list.map((r) => r[key]), list.map((r) => r[key]).sort((a, b) => a.localeCompare(b)));
        assert.deepEqual(Object.keys(list[0]), [idColumn, key, 'description']);

        assert.equal((await call('put', `/${id}`, { [key]: 'zz-renamed' })).status, 200);
        assert.equal((await call('put', `/${id}`, { [key]: 'zz-renamed' })).status, 200, 'unchanged');
        assert.equal((await call('delete', `/${id}`)).status, 200);
        assert.equal((await call('delete', `/${id}`)).status, 404);
        assert.equal((await call('put', `/${id}`, { [key]: 'x' })).status, 404);
      });

      test('names are required and unique', async () => {
        await call('post', '', { [key]: 'zz-once' });
        assert.equal((await call('post', '', { [key]: 'zz-once' })).status, 409);
        assert.equal((await call('post', '', {})).status, 400);
        assert.equal((await call('post', '', { [key]: 'x'.repeat(80) })).status, 500);
      });
    });
  }

  describe('role permissions', () => {
    const link = (json) => app.admin.post('/api/rabc/roles/permissions', { json });

    test('assigning a permission lets the role use it, immediately', async () => {
      assert.equal((await app.staff.put('/api/stasiun/AAI', { json: { lokasi: 'x' } })).status, 403);
      const permission = await app.models.Permission.findOne({ where: { permission_name: 'station:update' }, raw: true });
      assert.equal((await link({ role_id: 2, permission_id: permission.permission_id })).status, 200);
      assert.equal((await app.staff.put('/api/stasiun/AAI', { json: { lokasi: 'x' } })).status, 200);
      await app.models.RolePermission.destroy({ where: { role_id: 2 } });
      assert.equal((await app.staff.put('/api/stasiun/AAI', { json: { lokasi: 'x' } })).status, 403);
    });

    test('both ids are required, as single values', async () => {
      for (const bad of [{}, { role_id: 1 }, { role_id: [1, 2], permission_id: 1 }, { role_id: 1, permission_id: { a: 1 } }]) {
        assert.equal((await link(bad)).status, 400, JSON.stringify(bad));
      }
    });

    test('removing a link is unreachable', { todo: 'known bug: /roles/:id captures /roles/permissions' }, async () => {
      const res = await app.admin.delete('/api/rabc/roles/permissions', { json: { role_id: 2, permission_id: 1 } });
      assert.notEqual(res.status, 500);
    });

    test('a role that is in use cannot be deleted', { todo: 'known bug: users.role_id is set to NULL instead' }, async () => {
      const role = await app.models.Role.create({ role_name: 'zz-in-use' });
      await app.models.User.create({ username: 'holder', email: 'holder@example.test', password_hash: 'x', role_id: role.role_id });
      assert.equal((await app.admin.delete(`/api/rabc/roles/${role.role_id}`)).status, 400);
    });
  });
});
