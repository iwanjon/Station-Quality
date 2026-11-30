// Lookup tables: province, operating unit (UPT) and network group.
import { DataTypes as T } from 'sequelize';
import sequelize from '../config/database.js';
import { id } from './columns.js';

export const Provinsi = sequelize.define('provinsi', {
  provinsi_id: id(),
  nama_provinsi: T.STRING(32),
}, { tableName: 'provinsi' });

export const Upt = sequelize.define('upt', {
  upt_id: id(),
  nama_upt: T.TEXT,
  status: T.TINYINT,
}, { tableName: 'upt' });

export const Jaringan = sequelize.define('jaringan', {
  jaringan_id: id(),
  nama_jaringan: T.TEXT,
}, { tableName: 'jaringan' });
