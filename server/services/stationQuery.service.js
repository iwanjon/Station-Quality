// Station reads shared by several endpoints.
import { Op, col, fn, json, literal } from 'sequelize';
import { Stasiun, StasiunHistory, Provinsi, Upt, Jaringan } from '../models/index.js';
import { describeSensor, isInternalId, sensorLabel } from '../utils/sensorLabel.js';

// A history row is in use while its end date is empty or still ahead. Dates are stored in UTC, and
// metadata may announce a planned removal with a future end date.
export const IN_USE = { [Op.or]: [{ end_date: null }, { end_date: { [Op.gt]: fn('UTC_TIMESTAMP') } }] };
/** The same rule as a 0/1 value, so the answer stays right after a future end date has passed. */
export const inUseValue = () =>
  literal('(`stasiun_history`.`end_date` IS NULL OR `stasiun_history`.`end_date` > UTC_TIMESTAMP())');

const REFERENCE_INCLUDES = [
  { model: Jaringan, as: 'jaringanRef', attributes: [] },
  { model: Upt, as: 'uptRef', attributes: [] },
  { model: Provinsi, as: 'provinsiRef', attributes: [] },
];

/**
 * Station columns with their reference names, in response order.
 * @param {object}  [options]
 * @param {boolean} [options.withIds]             include the foreign key ids
 * @param {string}  [options.accelerometerAlias]  output name of `accelerometer`
 */
const stationAttributes = ({ withIds = true, accelerometerAlias = 'accelerometer' } = {}) => {
  const idColumn = (name) => (withIds ? [name] : []);
  return [
    'stasiun_id', 'net', 'kode_stasiun', 'lintang', 'bujur', 'elevasi', 'lokasi',
    [col('provinsiRef.nama_provinsi'), 'provinsi'], ...idColumn('provinsi_id'),
    [col('uptRef.nama_upt'), 'upt_penanggung_jawab'], ...idColumn('upt_id'),
    'status', 'tahun_instalasi',
    [col('jaringanRef.nama_jaringan'), 'jaringan'], ...idColumn('jaringan_id'),
    'prioritas', 'keterangan', ['accelerometer', accelerometerAlias], 'digitizer_komunikasi',
    'sensor_broadband', 'sensor_accelerometer',
    'tipe_shelter', 'lokasi_shelter', 'penjaga_shelter', 'kondisi_shelter', 'assets_shelter',
    'access_shelter', 'photo_shelter', 'penggantian_terakhir_alat', 'updated_at',
  ];
};

/** Stations as plain objects. `columns` takes the options of `stationAttributes`. */
export const findStations = ({ where, columns } = {}) =>
  Stasiun.findAll({ attributes: stationAttributes(columns), include: REFERENCE_INCLUDES, where, raw: true });

export const findActiveStations = () => findStations({ where: { status: 'aktif' } });

/** One station or undefined. */
export const findStationByCode = async (code, columns) =>
  (await findStations({ where: { kode_stasiun: code }, columns }))[0];

/** Station id -> sensor name of the newest still-open history row for the given channels. */
const latestSensors = async (channels) => {
  const rows = await StasiunHistory.findAll({
    attributes: ['stasiun_id', 'sensor_name'],
    where: { channel: { [Op.in]: channels }, ...IN_USE },
    order: [['start_date', 'DESC'], ['history_id', 'DESC']],
    raw: true,
  });
  const newest = new Map();
  for (const row of rows) {
    const name = row.sensor_name && !isInternalId(row.sensor_name) ? row.sensor_name : null;
    if (!newest.has(row.stasiun_id)) newest.set(row.stasiun_id, name);
  }
  return newest;
};

// How much a row tells about its sensor: a saved "Maker model" tells most.
const detail = ({ name, model, complete }) => (complete ? 4 : 0) + (model ? 2 : 0) + (name ? 1 : 0);

/**
 * Station id -> "Name - Model" of the seismometer on an active SHZ or BHZ channel. Of several active
 * rows, the one that tells most is used, and the newest among equals.
 */
const activeSeismometers = async () => {
  const rows = await StasiunHistory.findAll({
    attributes: [
      'stasiun_id',
      'sensor_name',
      [json('paz.name'), 'response_name'], // that one value, not the whole response
    ],
    where: { channel: { [Op.in]: ['shz', 'bhz'] }, ...IN_USE },
    order: [['start_date', 'DESC'], ['history_id', 'DESC']],
    raw: true,
  });
  const best = new Map();
  for (const row of rows) {
    const sensor = describeSensor(row);
    const current = best.get(row.stasiun_id);
    if (!current || detail(sensor) > detail(current)) best.set(row.stasiun_id, sensor);
  }
  return new Map([...best].map(([stationId, sensor]) => [stationId, sensorLabel(sensor)]));
};

// Units of ground acceleration as metadata spells them: M/S**2, m/s**2, m/s^2, m/s/s, m/s2.
export const isAccelerationUnit = (unit) =>
  typeof unit === 'string' && /^m\/s(\*\*2|\^2|\/s|2)$/.test(unit.replace(/\s+/g, '').toLowerCase());

/** Ids of stations with an in-use history row measuring acceleration: their accelerometer is active. */
const stationsWithActiveAccelerometer = async () => {
  const rows = await StasiunHistory.findAll({
    attributes: ['stasiun_id', 'input_unit'],
    where: { input_unit: { [Op.ne]: null }, ...IN_USE },
    group: ['stasiun_id', 'input_unit'],
    raw: true,
  });
  return new Set(rows.filter((row) => isAccelerationUnit(row.input_unit)).map((row) => row.stasiun_id));
};

/**
 * Stations with the sensors found in their history, using four queries in total.
 * The installed flag is renamed to `status_accelerometer`; `accelerometer_status` is 'active' when
 * an in-use history row measures acceleration (input unit M/S**2), else 'inactive'.
 */
export const findStationsWithSensors = async () => {
  const [stations, accelerometers, seismometers, activeAccelerometers] = await Promise.all([
    findStations({ columns: { accelerometerAlias: 'status_accelerometer' } }),
    latestSensors(['hnz']),
    activeSeismometers(),
    stationsWithActiveAccelerometer(),
  ]);
  return stations.map((station) => ({
    ...station,
    accelerometer: accelerometers.get(station.stasiun_id) ?? null,
    seismometer: seismometers.get(station.stasiun_id) ?? null,
    accelerometer_status: activeAccelerometers.has(station.stasiun_id) ? 'active' : 'inactive',
  }));
};
