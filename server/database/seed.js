// Starting data for a new database. Safe to run again: existing data is never changed.
// No user accounts are seeded; create the first one with `npm run admin:create`.
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { sequelize, Provinsi, Upt, Jaringan, Stasiun, Role, Permission } from '../models/index.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '../seeders/data');
const read = async (name) => JSON.parse(await fs.readFile(path.join(DATA, `${name}.json`), 'utf8'));

// Station rows refer to the reference rows by id, so these load only into empty tables, together.
const SAMPLE_TABLES = [['provinsi', Provinsi], ['upt', Upt], ['jaringan', Jaringan], ['stasiun', Stasiun]];

const seedSampleStations = async (transaction) => {
  for (const [, model] of SAMPLE_TABLES) {
    if ((await model.count({ transaction })) > 0) return 'stations: skipped, the tables already hold data';
  }
  for (const [name, model] of SAMPLE_TABLES) {
    await model.bulkCreate(await read(name), { transaction });
  }
  return `stations: loaded ${(await Stasiun.count({ transaction }))} sample stations`;
};

// Roles and permissions are matched by their unique names, so new ones are added on a later run.
const addMissing = async (name, model, transaction) => {
  const before = await model.count({ transaction });
  await model.bulkCreate(await read(name), { ignoreDuplicates: true, transaction });
  return `${name}: added ${(await model.count({ transaction })) - before}`;
};

export const runSeeders = () =>
  sequelize.transaction(async (transaction) => [
    await seedSampleStations(transaction),
    await addMissing('roles', Role, transaction),
    await addMissing('permissions', Permission, transaction),
  ]);
