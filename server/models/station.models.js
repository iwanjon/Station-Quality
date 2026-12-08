// Stations and everything recorded about them.
import { DataTypes as T } from 'sequelize';
import sequelize from '../config/database.js';
import { id, dateTimeText } from './columns.js';

export const Stasiun = sequelize.define('stasiun', {
  stasiun_id: id(),
  net: T.STRING(2),
  kode_stasiun: T.STRING(8),
  lintang: T.FLOAT,
  bujur: T.FLOAT,
  elevasi: T.FLOAT,
  lokasi: T.TEXT,
  provinsi_id: T.INTEGER,
  upt_id: T.INTEGER,
  status: T.STRING(10),
  tahun_instalasi: T.INTEGER,
  jaringan_id: T.INTEGER,
  prioritas: T.STRING(5),
  keterangan: T.TEXT,
  accelerometer: T.STRING(20),
  digitizer_komunikasi: T.TEXT,
  sensor_broadband: T.STRING(255), // written from the SLMON file by history_app, not editable
  sensor_accelerometer: T.STRING(255),
  tipe_shelter: T.STRING(10),
  lokasi_shelter: T.STRING(30),
  penjaga_shelter: T.STRING(10),
  kondisi_shelter: T.TEXT,
  assets_shelter: T.TEXT,
  access_shelter: T.TEXT,
  photo_shelter: T.TEXT,
  penggantian_terakhir_alat: dateTimeText(),
  updated_at: T.DATE,
}, { tableName: 'stasiun' });

/**
 * Instrument history, written by history_app. A row without `end_date` is still active.
 * `start_date` and `end_date` hold UTC, unlike the other DATETIME columns (see stasiunHistory.controller.js).
 */
export const StasiunHistory = sequelize.define('stasiun_history', {
  history_id: id(),
  stasiun_id: T.INTEGER,
  status: T.TINYINT, // not BOOLEAN: the API answers 0 or 1
  channel: T.STRING(10),
  location_code: T.STRING(8),
  sensor_name: T.TEXT,
  digitizer_name: T.TEXT,
  total_gain: T.BIGINT,
  input_unit: T.STRING(10),
  start_date: T.DATE,
  end_date: T.DATE,
  latitude: T.FLOAT,
  longitude: T.FLOAT,
  elevation: T.FLOAT,
  sampling_rate: T.FLOAT,
  paz: T.JSON,
  response_path: T.TEXT,
  created_at: T.DATE,
}, { tableName: 'stasiun_history' });

/** One station's mean availability for one day, written by the scheduler. */
export const Availability = sequelize.define('availability', {
  availability_id: id(),
  stasiun_id: T.INTEGER,
  tanggal: dateTimeText(),
  nilai_availability: T.FLOAT,
}, { tableName: 'availability' });

/** SLMON snapshots, written by the scheduler. */
export const LatencyHistory = sequelize.define('latency_history', {
  id: id(T.BIGINT),
  sta: T.STRING(10),
  ipaddr: T.STRING(45),
  net: T.STRING(10),
  time_from_api: dateTimeText(),
  latency1: T.INTEGER,
  latency2: T.INTEGER,
  latency3: T.INTEGER,
  latency4: T.INTEGER,
  latency5: T.INTEGER,
  latency6: T.INTEGER,
  ch1: T.STRING(10),
  ch2: T.STRING(10),
  ch3: T.STRING(10),
  ch4: T.STRING(10),
  ch5: T.STRING(10),
  ch6: T.STRING(10),
  location: T.STRING(255),
  provin: T.STRING(50),
  uptbmkg: T.STRING(100),
  longitude: T.DECIMAL(10, 6),
  latitude: T.DECIMAL(10, 6),
  recorded_at: T.DATE,
}, { tableName: 'latency_history' });

export const Document = sequelize.define('documents', {
  document_id: id(),
  stasiun_id: T.INTEGER,
  file_name: T.STRING(255),
  description: T.TEXT,
  file_path: T.STRING(500),
  uploaded_at: T.DATE,
}, { tableName: 'documents' });

/** Owned by history_app; declared so that migrations and the schema check cover it. */
export const MetadataXmlPath = sequelize.define('metadata_XML_path', {
  id: id(),
  path: T.TEXT,
  updated_at: T.DATE,
}, { tableName: 'metadata_XML_path' });
