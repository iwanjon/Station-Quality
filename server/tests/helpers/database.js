// Rebuilds the test database from the migrations and seeders, then adds accounts to test with.
import { TEST_DB, VERBOSE } from './setup.js';

export const PASSWORD = 'Passw0rd!test';
/** Accounts created by `resetDatabase`. `editor` holds every permission that a route checks. */
export const USERS = { admin: 'test_admin', staff: 'test_staff', editor: 'test_editor', disabled: 'test_disabled' };

export const EDITOR_PERMISSIONS = [
  'station:update', 'station:import', 'station_photo:upload', 'station_photo:delete',
  'station_document:upload', 'station_document:update', 'station_document:delete', 'station_history:update',
];

/** The models, after checking that they point at the throwaway database. */
export const loadModels = async () => {
  const models = await import('../../models/index.js');
  if (models.sequelize.config.database !== TEST_DB) {
    throw new Error(`Connected to "${models.sequelize.config.database}", expected "${TEST_DB}"`);
  }
  if (!VERBOSE) (await import('../../utils/logger.js')).default.silent = true;
  return models;
};

export async function emptyDatabase() {
  const { sequelize } = await loadModels();
  await sequelize.getQueryInterface().dropAllTables();
}

export async function migrate() {
  const { createMigrator } = await import('../../database/migrator.js');
  return createMigrator({ logger: undefined }).up();
}

const addAccounts = async () => {
  const { Role, Permission, RolePermission, User } = await loadModels();
  const bcrypt = (await import('bcrypt')).default;
  const editor = await Role.create({ role_name: 'test-editor' });
  const permissions = await Permission.findAll({ where: { permission_name: EDITOR_PERMISSIONS }, raw: true });
  await RolePermission.bulkCreate(
    permissions.map(({ permission_id }) => ({ role_id: editor.role_id, permission_id }))
  );

  const roleId = async (name) => (await Role.findOne({ where: { role_name: name }, raw: true })).role_id;
  const password_hash = await bcrypt.hash(PASSWORD, 4); // low cost: faster tests
  const account = (username, role_id, is_active = 1) =>
    ({ username, email: `${username}@example.test`, password_hash, role_id, is_active });
  await User.bulkCreate([
    account(USERS.admin, await roleId('administrator')),
    account(USERS.staff, await roleId('staff')),
    account(USERS.editor, editor.role_id),
    account(USERS.disabled, await roleId('administrator'), 0),
  ]);
};

/** A known state: current schema, sample stations, roles, permissions and test accounts. */
export async function resetDatabase() {
  await emptyDatabase();
  await migrate();
  const { runSeeders } = await import('../../database/seed.js');
  await runSeeders();
  await addAccounts();
}

export async function closeDatabase() {
  const { sequelize } = await loadModels();
  await sequelize.close();
}
