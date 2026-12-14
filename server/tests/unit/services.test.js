// Business rules that need neither a database nor the network.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/setup.js';

const availability = await import('../../services/availability.service.js');
const { loadAvailability } = await import('../../services/availabilitySources.js');
const csv = await import('../../services/stationImport.service.js');
const { findInvalidFields } = await import('../../services/stationUpdate.service.js');
const { latencyState, summarizeDailyLatency } = await import('../../services/latencyReport.service.js');
const { parseLatencyToSeconds, toLatencyRow } = await import('../../scripts/fetchLatencyHistory.js');
const { dailyMean } = await import('../../scripts/fetchAvailabilityHistory.js');
const { SLMON_FEED } = await import('../helpers/upstream.js');

describe('availability', () => {
  test('availability ranges use only the sources needed on each side of January 2025', async () => {
    const last = '2024-12-31';
    const first = '2025-01-01';
    const calls = [];
    const reader = (name, day) => async (range, station) => {
      calls.push([name, range, station]);
      return { AAI: [{ timestamp: day }] };
    };
    const fetch = (start_date, end_date) => loadAvailability({ start_date, end_date }, 'AAI',
      reader('archive', last), reader('current', first));
    const archived = ['archive', { start_date: last, end_date: last }, 'AAI'];
    const recent = ['current', { start_date: first, end_date: first }, 'AAI'];
    await fetch(last, last);
    await fetch(first, first);
    assert.deepEqual(await fetch(last, first), { AAI: [{ timestamp: last }, { timestamp: first }] });
    assert.deepEqual(calls, [archived, recent, archived, recent]);
  });

  const fallback = () => ({ start_date: 'd', end_date: 'd' });

  test('both dates are needed, otherwise the default range applies', () => {
    assert.deepEqual(availability.resolveDateRange({ start_date: '2026-01-01' }, fallback), fallback());
  });

  test('bad or reversed ranges are errors', () => {
    assert.match(availability.resolveDateRange({ start_date: 'x', end_date: '2026-01-01' }, fallback).error, /format/);
    assert.match(
      availability.resolveDateRange({ start_date: '2026-01-02', end_date: '2026-01-01' }, fallback).error,
      /less than/
    );
  });

  test('the live mean counts silent channels as zero', () => {
    const record = { timestamp: 't', SHZ: '90', SHN: '100', SHE: 'x', other: '1' };
    assert.deepEqual(availability.averageAvailability(record), { timestamp: 't', availability: 63.33 });
    assert.equal(availability.averageAvailability({ timestamp: 't' }).availability, null);
  });

  test('the stored daily mean ignores silent channels', () => {
    assert.equal(dailyMean({ SHZ: '90', SHN: '100', SHE: '0' }), 95);
    assert.equal(dailyMean({ SHZ: '0' }), null);
    assert.equal(dailyMean(undefined), null);
  });
});

describe('CSV import parsing', () => {
  const HEADERS = ['net', 'kode_stasiun', 'lintang', 'penggantian_terakhir_alat', 'is_sample'];
  const parse = (...lines) => csv.parseStationRows(HEADERS, lines);

  test('lines are split and quotes removed', () => {
    assert.deepEqual(csv.splitCsvLines('a\n\n b \n'), ['a', ' b ']);
    assert.deepEqual(csv.parseHeaders('"net", kode_stasiun\r'), ['net', 'kode_stasiun']);
  });

  test('values are converted and sample rows skipped', () => {
    const { stations, errors } = parse('IA,AAA,-1.5,,', 'IA,BBB,1,2026-01-01,true');
    assert.deepEqual(errors, []);
    assert.deepEqual(stations, [{ net: 'IA', kode_stasiun: 'AAA', lintang: -1.5, penggantian_terakhir_alat: null }]);
  });

  test('problems are reported with their line number', () => {
    const { errors } = parse('IA,AAA', ',BBB,1,,', 'IA,CCC,1,,', 'IA,CCC,1,,');
    assert.deepEqual(errors.map((e) => e.split(':')[0]), ['Row 2', 'Row 3', 'Row 5']);
  });
});

describe('station update payload', () => {
  test('known columns with plain values are accepted', () => {
    assert.deepEqual(findInvalidFields({ lokasi: 'x', elevasi: 1, keterangan: null, provinsi: 'Bali' }), []);
  });

  test('unknown columns, nested values and empty reference names are refused', () => {
    const payload = {
      password_hash: 'x', 'lokasi = 1, net': 'x', lokasi: { a: 1 }, net: ['IA'], provinsi: '',
      __proto__x: 1,
    };
    assert.equal(findInvalidFields(payload).length, Object.keys(payload).length);
  });

  test('protected columns are ignored rather than refused', () => {
    assert.deepEqual(findInvalidFields({ stasiun_id: 1, kode_stasiun: 'x', updated_at: 'x' }), []);
  });
});

describe('latency', () => {
  test('units are converted to seconds', () => {
    const cases = { '5': 5, '5s': 5, '2m': 120, '1.5h': 5400, '1d': 86400, NA: null, na: null, '': null, abc: null };
    for (const [text, seconds] of Object.entries(cases)) assert.equal(parseLatencyToSeconds(text), seconds, text);
    assert.equal(parseLatencyToSeconds(7), null);
  });

  test('a feed entry becomes a row with whole seconds', () => {
    const row = toLatencyRow(SLMON_FEED.features[0]);
    assert.equal(row.latency1, 5);
    assert.equal(row.latency2, 5400);
    assert.equal(row.latency4, 18);
    assert.equal(row.latency6, null);
    assert.equal(row.longitude, 100.5);
  });

  test('on, off or unknown', () => {
    const state = (latency1, latency2, latency3) => latencyState({ latency1, latency2, latency3 });
    assert.equal(state(1, 2, 3), 'ON');
    assert.equal(state(90000, 90000, 5), 'ON');
    assert.equal(state(86400, 90000, 90000), 'OFF');
    assert.equal(state(null, 1, 1), 'OFF');
    assert.equal(state(1, null, 1), null);
  });

  test('each station counts once per day, with its newest record', () => {
    const at = (day, hour, sta, latency) => ({
      sta, recorded_at: new Date(2026, 0, day, hour), latency1: latency, latency2: latency, latency3: latency,
    });
    // Newest first, as the query returns them.
    const rows = [at(2, 9, 'A', 1), at(1, 23, 'a', 1), at(1, 1, 'A', 90000), at(1, 1, 'B', 90000)];
    assert.deepEqual(summarizeDailyLatency(rows), [
      { date: '2026-01-01', ON: 1, OFF: 1 },
      { date: '2026-01-02', ON: 1, OFF: 0 },
    ]);
  });
});
