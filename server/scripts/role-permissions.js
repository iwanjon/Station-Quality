// Shows and changes what each role may do. Run on the server itself:
//
//   npm run role:permissions                                  roles and their permissions
//   npm run role:permissions -- <role>                        every permission, marked if granted
//   npm run role:permissions -- <role> grant <permission...>
//   npm run role:permissions -- <role> revoke <permission...>
import 'dotenv/config';
import { sequelize, Role, Permission, RolePermission } from '../models/index.js';
import { isAdminRole } from '../config/roles.js';

const USAGE = 'Usage: npm run role:permissions -- [<role> [grant|revoke <permission...>]]';

const grantedIds = async (role_id) =>
  new Set((await RolePermission.findAll({ where: { role_id }, raw: true })).map((link) => link.permission_id));

const allPermissions = () => Permission.findAll({ order: [['permission_name', 'ASC']], raw: true });

const describeRole = async ({ role_id, role_name }) => {
  if (isAdminRole(role_name)) return `${role_name}: everything (administrator)`;
  const ids = await grantedIds(role_id);
  const names = (await allPermissions()).filter((p) => ids.has(p.permission_id)).map((p) => p.permission_name);
  return `${role_name}: ${names.join(', ') || '(none)'}`;
};

const listRoles = async () => {
  const roles = await Role.findAll({ order: [['role_id', 'ASC']], raw: true });
  return (await Promise.all(roles.map(describeRole))).join('\n');
};

const showRole = async (role) => {
  const ids = await grantedIds(role.role_id);
  return (await allPermissions())
    .map((p) => `[${ids.has(p.permission_id) ? 'x' : ' '}] ${p.permission_name}  ${p.description ?? ''}`)
    .join('\n');
};

const change = async (role, action, names) => {
  const found = await Permission.findAll({ where: { permission_name: names }, raw: true });
  const unknown = names.filter((name) => !found.some((p) => p.permission_name === name));
  if (unknown.length > 0) throw new Error(`Unknown permission(s): ${unknown.join(', ')}. Nothing changed.`);

  const ids = found.map((p) => p.permission_id);
  await sequelize.transaction(async (transaction) => {
    await RolePermission.destroy({ where: { role_id: role.role_id, permission_id: ids }, transaction });
    if (action === 'grant') {
      await RolePermission.bulkCreate(
        ids.map((permission_id) => ({ role_id: role.role_id, permission_id })),
        { transaction }
      );
    }
  });
  return describeRole(role);
};

async function run([roleName, action, ...names]) {
  if (!roleName) return listRoles();

  const role = await Role.findOne({ where: { role_name: roleName }, raw: true });
  if (!role) throw new Error(`Role "${roleName}" does not exist.`);
  if (!action) return showRole(role);

  if (!['grant', 'revoke'].includes(action) || names.length === 0) throw new Error(USAGE);
  return change(role, action, names);
}

try {
  console.log(await run(process.argv.slice(2)));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
