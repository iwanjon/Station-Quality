// Database commands. See DATABASE.md.
//
//   node scripts/db.js migrate   apply pending migrations   (needs DB_MIGRATE=true)
//   node scripts/db.js undo      undo the latest migration  (needs DB_MIGRATE=true)
//   node scripts/db.js status    list applied and pending migrations
//   node scripts/db.js seed      add starting data          (needs DB_SEED=true)
//   node scripts/db.js check     compare the models with the database
import 'dotenv/config';
import { DATABASE } from '../config/env.js';
import sequelize from '../config/database.js';
import { createMigrator } from '../database/migrator.js';
import { runSeeders } from '../database/seed.js';
import { findSchemaDrift } from '../database/check.js';

const enabled = (flag) => {
  if (process.env[flag] === 'true') return true;
  console.log(`Skipped: set ${flag}=true to run this command.`);
  return false;
};

const names = (migrations) => migrations.map((m) => m.name).join(', ') || '(none)';

const COMMANDS = {
  async migrate() {
    if (!enabled('DB_MIGRATE')) return;
    console.log(`Applied: ${names(await createMigrator().up())}`);
  },
  async undo() {
    if (!enabled('DB_MIGRATE')) return;
    console.log(`Undone: ${names(await createMigrator().down())}`);
  },
  async status() {
    const migrator = createMigrator({ logger: undefined });
    console.log(`Applied: ${names(await migrator.executed())}`);
    console.log(`Pending: ${names(await migrator.pending())}`);
  },
  async seed() {
    if (!enabled('DB_SEED')) return;
    (await runSeeders()).forEach((line) => console.log(line));
  },
  async check() {
    const problems = await findSchemaDrift();
    if (problems.length === 0) return console.log('The models match the database.');
    problems.forEach((problem) => console.log(`- ${problem}`));
    process.exitCode = 1;
  },
};

const command = COMMANDS[process.argv[2]];
if (!command) {
  console.error(`Usage: node scripts/db.js <${Object.keys(COMMANDS).join('|')}>`);
  process.exit(1);
}

try {
  console.log(`Database "${DATABASE.name}" on ${DATABASE.host}:${DATABASE.port}`);
  await command();
} catch (error) {
  console.error(error.cause?.message ?? error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
