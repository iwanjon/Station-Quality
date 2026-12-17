// What a role may do. Administrators (config/roles.js) pass every check without database rows.
import { Permission, RolePermission } from '../models/index.js';

/**
 * Permission names granted to a role.
 * @param {number}   roleId
 * @param {string[]} [names]  only these names; all granted names when left out
 */
export const grantedPermissions = async (roleId, names) => {
  const links = await RolePermission.findAll({
    attributes: ['id'],
    where: { role_id: roleId },
    include: [{
      model: Permission,
      as: 'permission',
      attributes: ['permission_name'],
      ...(names ? { where: { permission_name: names } } : {}),
      required: true,
    }],
    raw: true,
    nest: true,
  });
  return links.map((link) => link.permission.permission_name).sort();
};
