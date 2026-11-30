// Turns province, network and UPT names into ids, creating missing rows.
import { Op, col, fn, where } from 'sequelize';
import { Provinsi, Jaringan, Upt } from '../models/index.js';
import logger from '../utils/logger.js';

/** `field` is the property name used by API payloads and CSV files. */
export const REFERENCES = {
  provinsi: { field: 'provinsi', model: Provinsi, idColumn: 'provinsi_id', nameColumn: 'nama_provinsi' },
  jaringan: { field: 'jaringan', model: Jaringan, idColumn: 'jaringan_id', nameColumn: 'nama_jaringan' },
  upt: { field: 'upt_penanggung_jawab', model: Upt, idColumn: 'upt_id', nameColumn: 'nama_upt' },
};

// Condition that finds `name` in `column`.
const MATCHERS = {
  exact: (column, name) => ({ [column]: name }),
  ignoreCase: (column, name) => where(fn('LOWER', col(column)), fn('LOWER', name)),
  partial: (column, name) => where(fn('LOWER', col(column)), { [Op.like]: fn('LOWER', `%${name}%`) }),
};

// Matching strategies, tried in order before a row is created.
export const EXACT_MATCH = ['exact'];
export const FUZZY_MATCH = ['exact', 'ignoreCase', 'partial'];

/**
 * Returns the id of the reference row called `name`.
 * @param {object}   reference  entry of REFERENCES
 * @param {string}   name
 * @param {string[]} matchers   EXACT_MATCH or FUZZY_MATCH
 * @param {object}   [options]
 * @param {object}   [options.transaction]
 */
export async function findOrCreateReference({ model, idColumn, nameColumn }, name, matchers, { transaction } = {}) {
  for (const key of matchers) {
    const row = await model.findOne({
      attributes: [idColumn, nameColumn],
      where: MATCHERS[key](nameColumn, name),
      raw: true,
      transaction,
    });
    if (row) {
      if (key !== 'exact') {
        logger.info(`${key} match for ${model.tableName}: "${name}" -> "${row[nameColumn]}"`);
      }
      return row[idColumn];
    }
  }

  const created = await model.create({ [nameColumn]: name }, { transaction });
  logger.info(`Created ${model.tableName} "${name}" with ID: ${created[idColumn]}`);
  return created[idColumn];
}
