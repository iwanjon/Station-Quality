// Station reads shared by several endpoints.
import { Op, col } from 'sequelize';
import { Stasiun, StasiunHistory, Provinsi, Upt, Jaringan } from '../models/index.js';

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
    where: { channel: { [Op.in]: channels }, end_date: null },
    order: [['start_date', 'DESC'], ['history_id', 'DESC']],
    raw: true,
  });
  const newest = new Map();
  for (const row of rows) {
    if (!newest.has(row.stasiun_id)) newest.set(row.stasiun_id, row.sensor_name);
  }
  return newest;
};

/**
 * Stations with the sensor names found in their history, using three queries in total.
 * The installed flag is renamed to `status_accelerometer`.
 */
export const findStationsWithSensors = async () => {
  const [stations, accelerometers, seismometers] = await Promise.all([
    findStations({ columns: { accelerometerAlias: 'status_accelerometer' } }),
    latestSensors(['hnz']),
    latestSensors(['shz', 'bhz']),
  ]);
  return stations.map((station) => ({
    ...station,
    accelerometer: accelerometers.get(station.stasiun_id) ?? null,
    seismometer: seismometers.get(station.stasiun_id) ?? null,
  }));
};
