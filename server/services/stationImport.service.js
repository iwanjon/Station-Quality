// CSV station import: parsing, validation and insertion.
import { Op, fn } from 'sequelize';
import { sequelize, Stasiun } from '../models/index.js';
import logger from '../utils/logger.js';
import { REFERENCES, FUZZY_MATCH, findOrCreateReference } from './stationReference.service.js';

// Columns written for each station, in insert order. The *_id values are resolved from names.
const INSERT_COLUMNS = [
  'net', 'kode_stasiun', 'lintang', 'bujur', 'elevasi', 'lokasi', 'provinsi_id', 'upt_id', 'status',
  'tahun_instalasi', 'jaringan_id', 'prioritas', 'keterangan', 'accelerometer', 'digitizer_komunikasi',
  'tipe_shelter', 'lokasi_shelter', 'penjaga_shelter', 'kondisi_shelter', 'assets_shelter',
  'access_shelter', 'photo_shelter', 'penggantian_terakhir_alat',
];

export const REQUIRED_HEADERS = [
  'net', 'kode_stasiun', 'lintang', 'bujur', 'elevasi', 'lokasi', 'provinsi',
  'upt_penanggung_jawab', 'status', 'tahun_instalasi', 'jaringan', 'prioritas',
  'keterangan', 'accelerometer', 'digitizer_komunikasi', 'tipe_shelter',
  'lokasi_shelter', 'penjaga_shelter', 'kondisi_shelter', 'assets_shelter',
  'access_shelter', 'photo_shelter', 'penggantian_terakhir_alat', 'is_sample',
];

const NUMERIC_HEADERS = ['lintang', 'bujur', 'elevasi', 'tahun_instalasi'];

// Order in which missing reference rows are created.
const IMPORT_REFERENCES = [REFERENCES.provinsi, REFERENCES.upt, REFERENCES.jaringan];

// Splits on every comma: quoted commas are not supported (known limitation).
const splitLine = (line) => line.split(',').map((value) => value.replace(/"/g, '').trim());

export const splitCsvLines = (text) => text.split('\n').filter((line) => line.trim());

export const parseHeaders = (headerLine) => splitLine(headerLine);

const toStation = (headers, values) => {
  const station = {};
  headers.forEach((header, index) => {
    if (header === 'is_sample') return;

    let value = values[index];
    if (NUMERIC_HEADERS.includes(header)) {
      value = value ? parseFloat(value) : null;
    } else if (header === 'penggantian_terakhir_alat') {
      value = value || null;
    }
    station[header] = value;
  });
  return station;
};

/** Parses the data lines. Rows flagged `is_sample` are skipped. */
export function parseStationRows(headers, dataLines) {
  const stations = [];
  const errors = [];
  const sampleIndex = headers.indexOf('is_sample');

  dataLines.forEach((line, index) => {
    const row = index + 2; // 1-based, after the header line
    try {
      const values = splitLine(line);
      if (values.length !== headers.length) {
        errors.push(`Row ${row}: Invalid number of columns`);
        return;
      }
      if (sampleIndex !== -1 && ['true', '1'].includes(values[sampleIndex])) return;

      const station = toStation(headers, values);
      if (!station.kode_stasiun || !station.net) {
        errors.push(`Row ${row}: Missing required fields (kode_stasiun, net)`);
        return;
      }
      if (stations.some((s) => s.kode_stasiun === station.kode_stasiun)) {
        errors.push(`Row ${row}: Duplicate kode_stasiun in file`);
        return;
      }
      stations.push(station);
    } catch (error) {
      logger.error(`Error parsing Row ${row}`, { error: error.message });
      errors.push(`Row ${row}: Error parsing data - ${error.message}`);
    }
  });

  return { stations, errors };
}

// How MySQL's accent and case insensitive collation sees a code.
const normalizeCode = (code) => String(code).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Codes from `stations` that are already in the database, found with one query. */
export async function findExistingCodes(stations) {
  const codes = stations.map((station) => station.kode_stasiun);
  const rows = await Stasiun.findAll({
    attributes: ['kode_stasiun'],
    where: { kode_stasiun: { [Op.in]: codes } },
    raw: true,
  });
  const existing = new Set(rows.map((row) => normalizeCode(row.kode_stasiun)));
  return codes.filter((code) => existing.has(normalizeCode(code)));
}

const insertStation = async (station, transaction) => {
  const record = { ...station };
  for (const reference of IMPORT_REFERENCES) {
    const name = station[reference.field];
    record[reference.idColumn] = name
      ? await findOrCreateReference(reference, name, FUZZY_MATCH, { transaction })
      : null;
  }

  const values = Object.fromEntries(INSERT_COLUMNS.map((column) => [column, record[column] ?? null]));
  await Stasiun.create({ ...values, updated_at: fn('NOW') }, { transaction });
};

/** Inserts all stations in one transaction. Returns the number inserted. */
export async function insertStations(stations) {
  try {
    // Committed when the callback resolves, rolled back when it throws.
    await sequelize.transaction(async (transaction) => {
      for (const station of stations) {
        await insertStation(station, transaction);
      }
    });
    return stations.length;
  } catch (error) {
    logger.error('Transaction rollback in CSV import due to error', { error: error.message, stack: error.stack });
    throw error;
  }
}
