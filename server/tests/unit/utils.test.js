import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/setup.js';

const { isValidEmail, isValidPassword, isScalar } = await import('../../utils/validators.js');
const { imageExtension } = await import('../../utils/imageType.js');
const { ensureTrailingSlash, ensureCleanStartingSlash } = await import('../../utils/pathHelper.js');
const { ISO_DATE_PATTERN, toUtcDateString } = await import('../../utils/dates.js');
const { resolveStoredPath, newStoredPath } = await import('../../services/documentStorage.service.js');

describe('validators', () => {
  test('e-mail addresses', () => {
    assert.equal(isValidEmail('a@b.co'), true);
    for (const bad of ['', 'a', 'a@b', 'a b@c.co', 'a@b .co']) assert.equal(isValidEmail(bad), false, bad);
  });

  test('passwords need four characters of text', () => {
    assert.equal(isValidPassword('abcd'), true);
    for (const bad of ['abc', 12345, null, ['abcd']]) assert.equal(isValidPassword(bad), false);
  });

  test('only single values are scalar', () => {
    for (const ok of ['a', '', 0, 5]) assert.equal(isScalar(ok), true);
    for (const bad of [null, undefined, true, [], ['a'], {}]) assert.equal(isScalar(bad), false);
  });
});

describe('image detection', () => {
  const SAMPLES = {
    '.jpg': Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    '.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    '.gif': Buffer.from('GIF89a...'),
    '.webp': Buffer.from('RIFF1234WEBPVP8 '),
  };

  test('the extension comes from the content', () => {
    for (const [extension, bytes] of Object.entries(SAMPLES)) {
      assert.equal(imageExtension(bytes, 'file.html'), extension);
    }
  });

  test('a matching extension in the name is kept', () => {
    assert.equal(imageExtension(SAMPLES['.jpg'], 'Photo.JPEG'), '.jpeg');
  });

  test('anything that is not a raster image is refused', () => {
    for (const text of ['<script>alert(1)</script>', '<svg xmlns="x"/>', '', 'MZ']) {
      assert.equal(imageExtension(Buffer.from(text), 'x.png'), null);
    }
  });
});

describe('paths and dates', () => {
  test('slashes are normalised', () => {
    assert.equal(ensureTrailingSlash(' http://a/b '), 'http://a/b/');
    assert.equal(ensureTrailingSlash('http://a/'), 'http://a/');
    assert.equal(ensureCleanStartingSlash('/static/x'), 'static/x');
    assert.throws(() => ensureTrailingSlash(undefined), TypeError);
  });

  test('ISO dates', () => {
    assert.match('2026-01-31', ISO_DATE_PATTERN);
    for (const bad of ['2026-1-31', '31-01-2026', '2026-01-31x', '../2026-01-01']) {
      assert.doesNotMatch(bad, ISO_DATE_PATTERN);
    }
    assert.equal(toUtcDateString(new Date('2026-03-04T23:59:00Z')), '2026-03-04');
  });

  test('stored documents stay inside the storage folder', () => {
    assert.ok(resolveStoredPath(newStoredPath('Report.PDF')).endsWith('.pdf'));
    for (const outside of ['../.env', 'storage/documents/../../.env', 'storage/documents-evil/x', 'C:/Windows/x']) {
      assert.throws(() => resolveStoredPath(outside), /Invalid document storage path/, outside);
    }
  });

  test('every new document path is different', () => {
    assert.notEqual(newStoredPath('a.txt'), newStoredPath('a.txt'));
  });
});
