// Rules for the station update payload.
import { REFERENCES } from './stationReference.service.js';

// Never writable through the update endpoint; silently dropped.
export const PROTECTED_FIELDS = new Set(['stasiun_id', 'kode_stasiun', 'updated_at']);

// The only column names that may appear in the UPDATE statement.
const EDITABLE_COLUMNS = new Set([
  'net', 'lintang', 'bujur', 'elevasi', 'lokasi', 'provinsi_id', 'upt_id', 'status', 'tahun_instalasi',
  'jaringan_id', 'prioritas', 'keterangan', 'accelerometer', 'digitizer_komunikasi', 'tipe_shelter',
  'lokasi_shelter', 'penjaga_shelter', 'kondisi_shelter', 'assets_shelter', 'access_shelter',
  'photo_shelter', 'penggantian_terakhir_alat',
]);

// Names that are turned into ids before the update.
const REFERENCE_FIELDS = new Set(Object.values(REFERENCES).map((reference) => reference.field));

// Objects and arrays are refused: the SQL formatter would expand them into SQL.
const isScalar = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value);

const isAcceptable = ([key, value]) => {
  if (PROTECTED_FIELDS.has(key)) return true;
  if (REFERENCE_FIELDS.has(key)) return typeof value === 'string' && value !== '';
  return EDITABLE_COLUMNS.has(key) && isScalar(value);
};

/** Names of the payload fields that are unknown or hold an unusable value. */
export const findInvalidFields = (payload) =>
  Object.entries(payload ?? {})
    .filter((entry) => !isAcceptable(entry))
    .map(([key]) => key);
