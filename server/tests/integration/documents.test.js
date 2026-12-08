import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, fileForm } from '../helpers/app.js';

describe('station documents', () => {
  let app;
  const base = '/api/stasiun/AAI/documents';
  before(async () => {
    app = await startApp();
  });
  // Remove through the API, so that no files stay in storage/documents.
  after(async () => {
    for (const { document_id } of (await app.staff.get(base)).body.data) {
      await app.editor.delete(`${base}/${document_id}`);
    }
    await app.stop();
  });

  const upload = (name, content = 'hello', { type = 'text/plain', url = base, ...fields } = {}) =>
    app.editor.post(url, { form: fileForm('file', name, type, content, fields) });

  test('upload, list, download, edit and delete', async () => {
    const created = await upload('Report.txt', 'the content', { description: '  first  ' });
    assert.equal(created.status, 201);
    const { data } = created.body;
    assert.deepEqual(Object.keys(data), ['document_id', 'file_name', 'description', 'uploaded_at']);
    assert.equal(data.description, 'first');

    const listed = (await app.staff.get(base)).body.data;
    assert.equal(listed[0].document_id, data.document_id);
    assert.equal(listed[0].file_path, undefined, 'storage paths stay private');

    const download = await app.staff.get(`${base}/${data.document_id}/download`);
    assert.equal(download.buffer.toString(), 'the content');
    assert.match(download.headers.get('content-disposition'), /attachment; filename="?Report\.txt"?/);

    const edited = await app.editor.patch(`${base}/${data.document_id}`, { json: { description: '' } });
    assert.equal(edited.body.data.description, null);

    assert.equal((await app.editor.delete(`${base}/${data.document_id}`)).status, 200);
    assert.equal((await app.editor.delete(`${base}/${data.document_id}`)).status, 404);
    assert.equal((await app.staff.get(`${base}/${data.document_id}/download`)).status, 404);
  });

  test('equal names get a number, ignoring case', async () => {
    const names = [];
    for (const name of ['Same.txt', 'Same.txt', 'same.TXT']) names.push((await upload(name)).body.data.file_name);
    assert.deepEqual(names, ['Same.txt', 'Same (1).txt', 'same (2).TXT']);
  });

  test('uploads at the same moment all get distinct names', async () => {
    const results = await Promise.all(Array.from({ length: 4 }, () => upload('Race.txt')));
    assert.ok(results.every((r) => r.status === 201), results.map((r) => r.status).join());
    assert.equal(new Set(results.map((r) => r.body.data.file_name)).size, 4);
  });

  test('a document belongs to one station only', async () => {
    const { document_id } = (await upload('Mine.txt')).body.data;
    const other = `/api/stasiun/ABJI/documents/${document_id}`;
    assert.equal((await app.staff.get(`${other}/download`)).status, 404);
    assert.equal((await app.editor.patch(other, { json: { description: 'x' } })).status, 404);
    assert.equal((await app.editor.delete(other)).status, 404);
  });

  test('staff can read documents but not change them', async () => {
    const { document_id } = (await upload('Readable.txt')).body.data;
    assert.equal((await app.staff.get(base)).status, 200);
    assert.equal((await app.staff.get(`${base}/${document_id}/download`)).status, 200);
    const form = fileForm('file', 'no.txt', 'text/plain', 'x');
    assert.equal((await app.staff.post(base, { form })).status, 403);
    assert.equal((await app.staff.patch(`${base}/${document_id}`, { json: { description: 'x' } })).status, 403);
    assert.equal((await app.staff.delete(`${base}/${document_id}`)).status, 403);
  });

  test('rejects file types, sizes and bad requests', async () => {
    assert.equal((await upload('run.exe')).status, 400);
    assert.equal((await upload('fake.pdf', 'x', { type: 'text/plain' })).status, 400);
    assert.equal((await upload('big.txt', Buffer.alloc(10 * 1024 * 1024 + 1))).status, 413);
    assert.equal((await upload('a.txt', 'x', { url: '/api/stasiun/NOPE/documents' })).status, 404);
    assert.equal((await app.editor.post(base, { form: new FormData() })).status, 400);
    assert.equal((await app.editor.patch(`${base}/1`, { json: { description: 5 } })).status, 400);
    assert.equal((await app.staff.get('/api/stasiun/NOPE/documents')).status, 404);
  });
});
