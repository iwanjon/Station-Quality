import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/setup.js';

const { isValidEmail, isValidPassword, isScalar } = await import('../../utils/validators.js');
const { imageExtension } = await import('../../utils/imageType.js');
const { ensureTrailingSlash, ensureCleanStartingSlash } = await import('../../utils/pathHelper.js');
const { ISO_DATE_PATTERN, toUtcDateString } = await import('../../utils/dates.js');
const { resolveStoredPath, newStoredPath } = await import('../../services/documentStorage.service.js');
const { normalizeText } = await import('../../utils/text.js');
const { isAdminRole, isProtectedRole } = await import('../../config/roles.js');
const { parseResponseName, describeSensor, sensorLabel } = await import('../../utils/sensorLabel.js');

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

describe('roles and text', () => {
  test('which roles are administrators or built in', () => {
    for (const name of ['admin', 'superadmin', 'administrator']) assert.equal(isAdminRole(name), true, name);
    for (const name of ['staff', 'Administrator', '', undefined]) assert.equal(isAdminRole(name), false, name);
    assert.equal(isProtectedRole({ role_id: 2, role_name: 'staff' }), true);
    assert.equal(isProtectedRole({ role_id: 7, role_name: 'admin' }), true);
    assert.equal(isProtectedRole({ role_id: 7, role_name: 'editor' }), false);
  });

  test('text is compared without case and accents', () => {
    assert.equal(normalizeText('Ána_Ç'), 'ana_c');
  });
});

describe('sensor labels', () => {
  test('maker and model are read from the response name', () => {
    const cases = {
      'NRL/Nanometrics/TrilliumCompact20.20.753/1': ['Nanometrics', 'TrilliumCompact20'],
      'NRL/Nanometrics/Trillium120PH_EG3_SG1203_LP120_STgroundVel/1': ['Nanometrics', 'Trillium120PH'],
      'NRL/Streckeisen/STS3.120.1500/1': ['Streckeisen', 'STS3'],
      'NRL/Streckeisen/STS-2.5_LP120_SG1500_STgroundVel/1': ['Streckeisen', 'STS-2.5'],
      'NRL/Guralp/CMG3T.120.1500/1': ['Guralp', 'CMG3T'],
      'NRL/ResponsePAZ/Nanometrics_Trillium120P_LP120_SG1201_STgroundVel/0': ['Nanometrics', 'Trillium120P'],
      'GFZ:IA1980:Trillium-120/g=1200': [null, 'Trillium-120'],
      'GFZ:IA1980:CMG-3T/100/g=1500': [null, 'CMG-3T'],
      'BMKG:STS-2/N/g=1500': [null, 'STS-2'],
    };
    for (const [name, [maker, model]] of Object.entries(cases)) {
      assert.deepEqual(parseResponseName(name), { maker, model }, name);
    }
  });

  test('names that say nothing about the instrument', () => {
    for (const name of ['IA.BATI.BHZ.2026.070.03.22.44', 'ResponsePAZ/20260311040821.422047.14', 'null', '', null, 5]) {
      assert.deepEqual(parseResponseName(name), { maker: null, model: null }, String(name));
    }
  });

  test('the stored name is preferred; internal ids are never shown', () => {
    const label = (sensor_name, response_name) => sensorLabel(describeSensor({ sensor_name, response_name }));
    assert.equal(label('VBB', 'GFZ:IA1980:Trillium-120/g=1200'), 'VBB - Trillium-120');
    assert.equal(label('Sensor/20250514103259.95107.7', 'NRL/Guralp/CMG3T.120.1500/1'), 'Guralp - CMG3T');
    assert.equal(label('EQMet', null), 'EQMet');
    assert.equal(label('Sensor/20260311040821.42196.13', 'GFZ:IA1980:BBVS-120/g=2000'), 'BBVS-120');
    assert.equal(label('Sensor/20260311040821.42196.13', 'IA.BATI.BHZ.2026.070'), 'Unknown');
    assert.equal(label(null, null), 'Unknown');
  });

  test('a saved "Maker model" is shown as saved, not mixed with the response name', () => {
    const label = (sensor_name, response_name) => sensorLabel(describeSensor({ sensor_name, response_name }));
    // The response is a template: LUJI's STS-2.5 uses the STS3 response, IBTI's Horizon the Trillium120Q one.
    assert.equal(label('Streckeisen STS-2.5', 'NRL/Streckeisen/STS3.120.1500/1'), 'Streckeisen STS-2.5');
    assert.equal(label('Nanometrics Trillium 120 Horizon', 'NRL/Nanometrics/Trillium120Q_g3.120.1203/1'),
      'Nanometrics Trillium 120 Horizon');
    assert.equal(label('', 'NRL/Guralp/CMG3T.120.1500/1'), 'Guralp - CMG3T');  // nothing saved: the response
    assert.equal(label('Datalogger/20210812124112.707195.6', null), 'Unknown');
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
