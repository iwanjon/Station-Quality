// Starts the real application against the test database and talks to it over HTTP.
import './setup.js';
import { startUpstream } from './upstream.js';
import { PASSWORD, USERS, resetDatabase, closeDatabase, loadModels } from './database.js';

const toResponse = async (res) => {
  const buffer = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get('content-type') ?? '';
  return {
    status: res.status,
    headers: res.headers,
    buffer,
    body: type.includes('json') && buffer.length > 0 ? JSON.parse(buffer.toString('utf8')) : undefined,
  };
};

/** A multipart body holding one file and optional text fields. */
export const fileForm = (field, name, type, content, fields = {}) => {
  const form = new FormData();
  form.set(field, new Blob([content], { type }), name);
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
};

/**
 * Resets the database, starts a fake upstream and the app.
 * Returns `{ upstream, models, anonymous, admin, staff, editor, stop }`; each client has
 * get, post, put, patch and delete.
 */
export async function startApp() {
  const upstream = await startUpstream(); // sets the upstream URLs before the app reads them
  const { default: app } = await import('../../app.js');
  await resetDatabase();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const client = (cookie) => {
    const send = async (method, url, { json, form, headers = {} } = {}) => {
      const init = { method, headers: { ...(cookie && { cookie }), ...headers } };
      if (json !== undefined) {
        init.headers['content-type'] = 'application/json';
        init.body = typeof json === 'string' ? json : JSON.stringify(json);
      }
      if (form) init.body = form;
      return toResponse(await fetch(base + url, init));
    };
    return {
      cookie,
      get: (url, options) => send('GET', url, options),
      post: (url, options) => send('POST', url, options),
      put: (url, options) => send('PUT', url, options),
      patch: (url, options) => send('PATCH', url, options),
      delete: (url, options) => send('DELETE', url, options),
    };
  };

  const anonymous = client();
  const login = async (identifier, password = PASSWORD) => {
    const res = await anonymous.post('/api/user/login', { json: { identifier, password } });
    if (res.status !== 200) throw new Error(`login of ${identifier} failed: ${res.status}`);
    return client(res.headers.get('set-cookie').split(';')[0]);
  };

  return {
    upstream,
    models: await loadModels(),
    anonymous,
    client,
    login,
    admin: await login(USERS.admin),
    staff: await login(USERS.staff),
    editor: await login(USERS.editor),
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await upstream.close();
      await closeDatabase();
    },
  };
}
