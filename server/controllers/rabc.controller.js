// Roles, permissions and the links between them.
import { Role, Permission, RolePermission } from '../models/index.js';
import { sendFailure } from '../utils/response.js';
import { isScalar } from '../utils/validators.js';

const serverError = (res, action, error) => {
  console.error(`Error ${action}:`, error);
  return sendFailure(res, 500, 'Internal server error');
};

/** The MySQL error code behind a Sequelize error. */
const databaseCode = (error) => error.parent?.code;

/** Handlers for a table made of an id, a unique name and a description. */
const namedResource = ({ model, idColumn, nameColumn, label, inUseMessage }) => {
  const plural = model.tableName;
  const singular = label.toLowerCase();
  const missingName = `${nameColumn} is required`;
  const duplicate = `${label} name already exists`;
  const notFound = `${label} not found`;

  const writeError = (res, action, error) =>
    databaseCode(error) === 'ER_DUP_ENTRY'
      ? sendFailure(res, 409, duplicate)
      : serverError(res, action, error);

  return {
    list: async (req, res) => {
      try {
        const rows = await model.findAll({ order: [[nameColumn, 'ASC']], raw: true });
        res.json({ success: true, data: rows });
      } catch (error) {
        serverError(res, `fetching ${plural}`, error);
      }
    },

    create: async (req, res) => {
      try {
        const { [nameColumn]: name, description } = req.body;
        if (!name) return sendFailure(res, 400, missingName);

        const row = await model.create({ [nameColumn]: name, description: description || null });
        res.status(201).json({
          success: true,
          message: `${label} created successfully`,
          data: { [idColumn]: row[idColumn], [nameColumn]: name, description },
        });
      } catch (error) {
        writeError(res, `creating ${singular}`, error);
      }
    },

    update: async (req, res) => {
      try {
        const { id } = req.params;
        const { [nameColumn]: name, description } = req.body;
        if (!name) return sendFailure(res, 400, missingName);

        const [matched] = await model.update(
          { [nameColumn]: name, description: description || null },
          { where: { [idColumn]: id } }
        );
        if (matched === 0) return sendFailure(res, 404, notFound);
        res.json({ success: true, message: `${label} updated successfully` });
      } catch (error) {
        writeError(res, `updating ${singular}`, error);
      }
    },

    // Links in role_permissions are removed by ON DELETE CASCADE.
    remove: async (req, res) => {
      try {
        const deleted = await model.destroy({ where: { [idColumn]: req.params.id } });
        if (deleted === 0) return sendFailure(res, 404, notFound);
        res.json({ success: true, message: `${label} deleted successfully` });
      } catch (error) {
        if (inUseMessage && databaseCode(error) === 'ER_ROW_IS_REFERENCED_2') {
          return sendFailure(res, 400, inUseMessage);
        }
        serverError(res, `deleting ${singular}`, error);
      }
    },
  };
};

export const permissions = namedResource({
  model: Permission,
  idColumn: 'permission_id',
  nameColumn: 'permission_name',
  label: 'Permission',
});

// KNOWN BUG: `users.role_id` is SET NULL on delete, so a role that is in use, including
// "administrator", is deleted and its users lose their role. `inUseMessage` never applies.
export const roles = namedResource({
  model: Role,
  idColumn: 'role_id',
  nameColumn: 'role_name',
  label: 'Role',
  inUseMessage: 'Cannot delete role because it is assigned to existing users. Reassign users first.',
});

/** The ids of a role/permission link, or null when either is missing or not a single value. */
const linkIds = ({ role_id, permission_id } = {}) =>
  [role_id, permission_id].every((value) => value && isScalar(value)) ? { role_id, permission_id } : null;

const LINK_IDS_REQUIRED = 'role_id and permission_id are required';

export const assignPermissionToRole = async (req, res) => {
  try {
    const link = linkIds(req.body);
    if (!link) return sendFailure(res, 400, LINK_IDS_REQUIRED);

    // INSERT IGNORE: assigning a link again, or an unknown id, is not reported as an error.
    await RolePermission.bulkCreate([link], { ignoreDuplicates: true });
    res.json({ success: true, message: 'Permission successfully assigned to role' });
  } catch (error) {
    if (databaseCode(error) === 'ER_NO_REFERENCED_ROW_2') {
      return sendFailure(res, 404, 'Role or Permission ID does not exist');
    }
    serverError(res, 'assigning permission', error);
  }
};

export const removePermissionFromRole = async (req, res) => {
  try {
    const link = linkIds(req.body);
    if (!link) return sendFailure(res, 400, LINK_IDS_REQUIRED);

    const deleted = await RolePermission.destroy({ where: link });
    if (deleted === 0) {
      return sendFailure(res, 404, 'That permission is not assigned to that role');
    }
    res.json({ success: true, message: 'Permission removed from role successfully' });
  } catch (error) {
    serverError(res, 'removing permission from role', error);
  }
};
