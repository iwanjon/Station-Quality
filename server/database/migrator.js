// Runs the files in ../migrations in name order and remembers them in the `SequelizeMeta` table.
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { Umzug, SequelizeStorage } from 'umzug';
import sequelize from '../config/database.js';

const MIGRATIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../migrations');

export const createMigrator = ({ logger = console } = {}) =>
  new Umzug({
    migrations: {
      glob: ['*.js', { cwd: MIGRATIONS }],
      resolve: ({ name, path: file, context }) => {
        const load = () => import(pathToFileURL(file));
        return {
          name,
          up: async () => (await load()).up({ context }),
          down: async () => (await load()).down({ context }),
        };
      },
    },
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    logger,
  });
