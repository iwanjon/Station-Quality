// SQL shared by the station endpoints.

/**
 * Station columns joined with their reference names.
 * @param {object}  [options]
 * @param {boolean} [options.withIds]             include the foreign key ids
 * @param {string}  [options.accelerometerAlias]  output name of `s.accelerometer`
 */
const stationColumns = ({ withIds = true, accelerometerAlias = 'accelerometer' } = {}) => {
  const id = (column) => (withIds ? `${column},` : '');
  return `
    s.stasiun_id, s.net, s.kode_stasiun, s.lintang, s.bujur, s.elevasi, s.lokasi,
    p.nama_provinsi AS provinsi, ${id('s.provinsi_id')}
    u.nama_upt AS upt_penanggung_jawab, ${id('s.upt_id')}
    s.status, s.tahun_instalasi,
    j.nama_jaringan AS jaringan, ${id('s.jaringan_id')}
    s.prioritas, s.keterangan, s.accelerometer AS ${accelerometerAlias}, s.digitizer_komunikasi,
    s.tipe_shelter, s.lokasi_shelter, s.penjaga_shelter, s.kondisi_shelter, s.assets_shelter,
    s.access_shelter, s.photo_shelter, s.penggantian_terakhir_alat, s.updated_at`;
};

const STATION_JOINS = `
  FROM stasiun s
  LEFT JOIN jaringan j ON s.jaringan_id = j.jaringan_id
  LEFT JOIN upt u ON s.upt_id = u.upt_id
  LEFT JOIN provinsi p ON s.provinsi_id = p.provinsi_id`;

export const SELECT_STATIONS = `SELECT ${stationColumns()} ${STATION_JOINS}`;
export const SELECT_ACTIVE_STATIONS = `${SELECT_STATIONS} WHERE s.status = 'aktif'`;
export const SELECT_STATION_BY_CODE = `${SELECT_STATIONS} WHERE s.kode_stasiun = ?`;
export const SELECT_UPDATED_STATION =
  `SELECT ${stationColumns({ withIds: false })} ${STATION_JOINS} WHERE s.kode_stasiun = ?`;

/** CTE holding the newest still-open sensor per station for the given channels. */
const latestSensor = (name, channels) => `
  ${name} AS (
    SELECT stasiun_id, sensor_name,
      ROW_NUMBER() OVER (PARTITION BY stasiun_id ORDER BY start_date DESC, history_id DESC) AS rn
    FROM stasiun_history
    WHERE channel IN (${channels.map((c) => `'${c}'`).join(', ')}) AND end_date IS NULL
  )`;

// `accelerometer` and `seismometer` are sensor names from history; the installed flag is renamed.
export const SELECT_STATIONS_WITH_SENSORS = `
  WITH ${latestSensor('acc_latest', ['hnz'])},
       ${latestSensor('seis_latest', ['shz', 'bhz'])}
  SELECT ${stationColumns({ accelerometerAlias: 'status_accelerometer' })},
    a.sensor_name AS accelerometer,
    se.sensor_name AS seismometer
  ${STATION_JOINS}
  LEFT JOIN acc_latest a ON s.stasiun_id = a.stasiun_id AND a.rn = 1
  LEFT JOIN seis_latest se ON s.stasiun_id = se.stasiun_id AND se.rn = 1`;
