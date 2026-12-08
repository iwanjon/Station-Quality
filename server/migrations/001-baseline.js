// The schema as it stood when the project moved to ORM migrations (old SQL files 001 to 010).
//
// - On an empty database it creates every table.
// - On a database built by the old SQL runner it changes nothing. It checks that the expected
//   columns exist and records itself as applied.
//
// Never edit an applied migration; add a new one.
import { DataTypes as T, literal } from 'sequelize';

const id = (type = T.INTEGER) => ({ type, primaryKey: true, autoIncrement: true, allowNull: false });
const required = (type) => ({ type, allowNull: false });
const flag = (defaultValue) => ({ type: 'TINYINT(1)', defaultValue });
const now = () => ({ type: T.DATE, defaultValue: literal('CURRENT_TIMESTAMP') });
const touched = (type = 'DATETIME') => ({ type: `${type} NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP` });
const timestamp = () => ({ type: 'TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP' });

/** A foreign key column. `name` is the constraint name used by existing databases. */
const reference = (table, column, name, { onDelete, onUpdate, ...options } = {}) => ({
  columns: [column],
  type: 'foreign key',
  name,
  references: { table, field: column },
  onDelete,
  onUpdate,
  ...options,
});

const CASCADING = { onDelete: 'CASCADE', onUpdate: 'CASCADE' };
const NULLING = { onDelete: 'SET NULL', onUpdate: 'CASCADE' };

// In creation order: a table comes after the tables it refers to.
export const TABLES = {
  provinsi: {
    columns: { provinsi_id: id(), nama_provinsi: required(T.STRING(32)) },
  },
  upt: {
    columns: { upt_id: id(), nama_upt: required(T.TEXT), status: flag(1) },
  },
  jaringan: {
    columns: { jaringan_id: id(), nama_jaringan: required(T.TEXT) },
  },
  stasiun: {
    columns: {
      stasiun_id: id(),
      net: T.STRING(2),
      kode_stasiun: { type: T.STRING(8), allowNull: false, unique: true },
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
      tipe_shelter: T.STRING(10),
      lokasi_shelter: T.STRING(30),
      penjaga_shelter: T.STRING(10),
      kondisi_shelter: T.TEXT,
      assets_shelter: T.TEXT,
      access_shelter: T.TEXT,
      photo_shelter: T.TEXT,
      penggantian_terakhir_alat: T.DATE,
      updated_at: touched(),
    },
    foreignKeys: [
      reference('provinsi', 'provinsi_id', 'fk_stasiun_provinsi', NULLING),
      reference('upt', 'upt_id', 'fk_stasiun_upt', NULLING),
      reference('jaringan', 'jaringan_id', 'fk_stasiun_jaringan', NULLING),
    ],
  },
  stasiun_history: {
    columns: {
      history_id: id(),
      stasiun_id: T.INTEGER,
      status: flag(0),
      channel: T.STRING(10),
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
      created_at: now(),
    },
    // Databases built by the old runner also carry a second, conflicting key on this column.
    foreignKeys: [reference('stasiun', 'stasiun_id', 'fk_history_stasiun', CASCADING)],
  },
  availability: {
    columns: {
      availability_id: id(),
      stasiun_id: T.INTEGER,
      tanggal: T.DATE,
      nilai_availability: T.FLOAT,
    },
    foreignKeys: [reference('stasiun', 'stasiun_id', 'fk_availability_stasiun', CASCADING)],
  },
  latency_history: {
    columns: {
      id: id(T.BIGINT),
      sta: required(T.STRING(10)),
      ipaddr: T.STRING(45),
      net: T.STRING(10),
      time_from_api: T.DATE,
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
      recorded_at: timestamp(),
    },
  },
  metadata_XML_path: {
    columns: {
      id: id(),
      path: required(T.TEXT),
      updated_at: { type: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP' },
    },
  },
  roles: {
    columns: {
      role_id: id(),
      role_name: { type: T.STRING(50), allowNull: false, unique: true },
      description: T.STRING(255),
    },
  },
  permissions: {
    columns: {
      permission_id: id(),
      permission_name: { type: T.STRING(50), allowNull: false, unique: true },
      description: T.STRING(255),
    },
  },
  role_permissions: {
    columns: { id: id(), role_id: required(T.INTEGER), permission_id: required(T.INTEGER) },
    foreignKeys: [
      reference('roles', 'role_id', 'role_permissions_ibfk_1', { onDelete: 'CASCADE' }),
      reference('permissions', 'permission_id', 'role_permissions_ibfk_2', { onDelete: 'CASCADE' }),
    ],
  },
  users: {
    columns: {
      user_id: id(),
      username: { type: T.STRING(50), allowNull: false, unique: true },
      email: { type: T.STRING(100), allowNull: false, unique: true },
      password_hash: required(T.STRING(255)),
      role_id: T.INTEGER,
      upt_id: T.INTEGER,
      is_active: flag(1),
      created_at: timestamp(),
      updated_at: touched('TIMESTAMP'),
      status: flag(1),
    },
    foreignKeys: [
      reference('roles', 'role_id', 'users_ibfk_1', { onDelete: 'SET NULL' }),
      reference('upt', 'upt_id', 'fk_users_upt', { onDelete: 'SET NULL' }),
    ],
  },
  refresh_tokens: {
    columns: {
      token_id: id(),
      user_id: required(T.INTEGER),
      token: { type: T.STRING(255), allowNull: false, unique: true },
      expires_at: required(T.DATE),
      created_at: timestamp(),
    },
    foreignKeys: [reference('users', 'user_id', 'refresh_tokens_ibfk_1', { onDelete: 'CASCADE' })],
  },
};

/** Lower-cased table names: MySQL on Windows stores them that way. */
const existingTables = async (queryInterface) =>
  new Set((await queryInterface.showAllTables()).map((name) => String(name.tableName ?? name).toLowerCase()));

/** Throws when a database built earlier lacks a table or column that the application needs. */
const verifyExisting = async (queryInterface, present) => {
  const problems = [];
  for (const [table, { columns }] of Object.entries(TABLES)) {
    if (!present.has(table.toLowerCase())) {
      problems.push(`table ${table} is missing`);
      continue;
    }
    const actual = await queryInterface.describeTable(table);
    const missing = Object.keys(columns).filter((column) => !actual[column]);
    if (missing.length > 0) problems.push(`table ${table} lacks: ${missing.join(', ')}`);
  }
  if (problems.length > 0) {
    throw new Error(`This database has an incomplete older schema; fix it before migrating.\n- ${problems.join('\n- ')}`);
  }
};

export async function up({ context: queryInterface }) {
  const present = await existingTables(queryInterface);
  if (present.has('stasiun')) {
    await verifyExisting(queryInterface, present);
    return;
  }

  for (const [table, { columns, foreignKeys = [] }] of Object.entries(TABLES)) {
    // A table may exist already if an earlier run stopped part way.
    if (present.has(table.toLowerCase())) continue;
    await queryInterface.createTable(table, columns);
    for (const { columns: fields, ...constraint } of foreignKeys) {
      await queryInterface.addConstraint(table, { fields, ...constraint });
    }
  }
}

export async function down() {
  throw new Error('The baseline cannot be undone: it would drop every table and all of its data.');
}
