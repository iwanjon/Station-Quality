// Turns province, network and UPT names into ids, creating missing rows.
import logger from '../utils/logger.js';

/** `field` is the property name used by API payloads and CSV files. */
export const REFERENCES = {
  provinsi: { field: 'provinsi', table: 'provinsi', idColumn: 'provinsi_id', nameColumn: 'nama_provinsi' },
  jaringan: { field: 'jaringan', table: 'jaringan', idColumn: 'jaringan_id', nameColumn: 'nama_jaringan' },
  upt: { field: 'upt_penanggung_jawab', table: 'upt', idColumn: 'upt_id', nameColumn: 'nama_upt' },
};

const MATCHERS = {
  exact: { where: (column) => `${column} = ?`, value: (name) => name },
  ignoreCase: { where: (column) => `LOWER(${column}) = LOWER(?)`, value: (name) => name },
  partial: { where: (column) => `LOWER(${column}) LIKE LOWER(?)`, value: (name) => `%${name}%` },
};

// Matching strategies, tried in order before a row is created.
export const EXACT_MATCH = ['exact'];
export const FUZZY_MATCH = ['exact', 'ignoreCase', 'partial'];

/**
 * Returns the id of the reference row called `name`.
 * @param {object}   db        pool or transaction connection
 * @param {object}   reference entry of REFERENCES
 * @param {string}   name
 * @param {string[]} matchers  EXACT_MATCH or FUZZY_MATCH
 */
export async function findOrCreateReference(db, { table, idColumn, nameColumn }, name, matchers) {
  for (const key of matchers) {
    const matcher = MATCHERS[key];
    const [rows] = await db.query(
      `SELECT ${idColumn}, ${nameColumn} FROM ${table} WHERE ${matcher.where(nameColumn)}`,
      [matcher.value(name)]
    );
    if (rows.length > 0) {
      if (key !== 'exact') {
        logger.info(`${key} match for ${table}: "${name}" -> "${rows[0][nameColumn]}"`);
      }
      return rows[0][idColumn];
    }
  }

  const [result] = await db.query(`INSERT INTO ${table} (${nameColumn}) VALUES (?)`, [name]);
  logger.info(`Created ${table} "${name}" with ID: ${result.insertId}`);
  return result.insertId;
}
