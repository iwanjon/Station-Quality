// Compares the models with the tables that really exist, to catch drift early.
import { sequelize } from '../models/index.js';

// Model type -> database column types that match it.
const COMPATIBLE = {
  INTEGER: /^INT/, BIGINT: /^BIGINT/, TINYINT: /^TINYINT/, FLOAT: /^(FLOAT|DECIMAL|DOUBLE)/,
  DECIMAL: /^DECIMAL/, STRING: /^(VARCHAR|CHAR|TEXT)/, TEXT: /^(TEXT|MEDIUMTEXT|LONGTEXT|VARCHAR)/,
  DATE: /^(DATETIME|TIMESTAMP)/, DATETIME: /^(DATETIME|TIMESTAMP)/, JSON: /^(JSON|LONGTEXT)/,
};

const compareModel = async (model) => {
  const table = model.getTableName();
  let columns;
  try {
    columns = await sequelize.getQueryInterface().describeTable(table);
  } catch {
    return [`table "${table}" does not exist`];
  }

  const problems = [];
  for (const attribute of Object.values(model.rawAttributes)) {
    const column = columns[attribute.field];
    if (!column) {
      problems.push(`${table}.${attribute.field} is in the model but not in the database`);
      continue;
    }
    const expected = attribute.databaseType ?? attribute.type.key;
    if (!COMPATIBLE[expected]?.test(column.type.toUpperCase())) {
      problems.push(`${table}.${attribute.field}: model expects ${expected}, database has ${column.type}`);
    }
  }
  const declared = new Set(Object.values(model.rawAttributes).map((attribute) => attribute.field));
  for (const name of Object.keys(columns).filter((column) => !declared.has(column))) {
    problems.push(`${table}.${name} is in the database but not in the model`);
  }
  return problems;
};

/** Differences between models and database; an empty list means they agree. */
export async function findSchemaDrift() {
  const problems = [];
  for (const model of Object.values(sequelize.models)) {
    problems.push(...(await compareModel(model)));
  }
  return problems;
}
