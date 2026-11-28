// Roles, permissions and the links between them.
import pool from '../config/database.js';
import { sendFailure } from '../utils/response.js';

const serverError = (res, action, error) => {
  console.error(`Error ${action}:`, error);
  return sendFailure(res, 500, 'Internal server error');
};

/**
 * Handlers for a table made of an id, a unique name and a description.
 * All identifiers passed in are constants from this file, never request data.
 */
const namedResource = ({ table, idColumn, nameColumn, label, inUseMessage }) => {
  const plural = table;
  const singular = label.toLowerCase();
  const missingName = `${nameColumn} is required`;
  const duplicate = `${label} name already exists`;
  const notFound = `${label} not found`;

  const writeError = (res, action, error) =>
    error.code === 'ER_DUP_ENTRY'
      ? sendFailure(res, 409, duplicate)
      : serverError(res, action, error);

  return {
    list: async (req, res) => {
      try {
        const [rows] = await pool.query(`SELECT * FROM ${table} ORDER BY ${nameColumn} ASC`);
        res.json({ success: true, data: rows });
      } catch (error) {
        serverError(res, `fetching ${plural}`, error);
      }
    },

    create: async (req, res) => {
      try {
        const { [nameColumn]: name, description } = req.body;
        if (!name) return sendFailure(res, 400, missingName);

        const [result] = await pool.query(
          `INSERT INTO ${table} (${nameColumn}, description) VALUES (?, ?)`,
          [name, description || null]
        );
        res.status(201).json({
          success: true,
          message: `${label} created successfully`,
          data: { [idColumn]: result.insertId, [nameColumn]: name, description },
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

        const [result] = await pool.query(
          `UPDATE ${table} SET ${nameColumn} = ?, description = ? WHERE ${idColumn} = ?`,
          [name, description || null, id]
        );
        if (result.affectedRows === 0) return sendFailure(res, 404, notFound);
        res.json({ success: true, message: `${label} updated successfully` });
      } catch (error) {
        writeError(res, `updating ${singular}`, error);
      }
    },

    // Links in role_permissions are removed by ON DELETE CASCADE.
    remove: async (req, res) => {
      try {
        const [result] = await pool.query(`DELETE FROM ${table} WHERE ${idColumn} = ?`, [req.params.id]);
        if (result.affectedRows === 0) return sendFailure(res, 404, notFound);
        res.json({ success: true, message: `${label} deleted successfully` });
      } catch (error) {
        if (inUseMessage && error.code === 'ER_ROW_IS_REFERENCED_2') {
          return sendFailure(res, 400, inUseMessage);
        }
        serverError(res, `deleting ${singular}`, error);
      }
    },
  };
};

export const permissions = namedResource({
  table: 'permissions',
  idColumn: 'permission_id',
  nameColumn: 'permission_name',
  label: 'Permission',
});

export const roles = namedResource({
  table: 'roles',
  idColumn: 'role_id',
  nameColumn: 'role_name',
  label: 'Role',
  inUseMessage: 'Cannot delete role because it is assigned to existing users. Reassign users first.',
});

const LINK_IDS_REQUIRED = 'role_id and permission_id are required';

export const assignPermissionToRole = async (req, res) => {
  try {
    const { role_id, permission_id } = req.body;
    if (!role_id || !permission_id) return sendFailure(res, 400, LINK_IDS_REQUIRED);

    // IGNORE: assigning an existing link again is not an error.
    await pool.query(
      'INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
      [role_id, permission_id]
    );
    res.json({ success: true, message: 'Permission successfully assigned to role' });
  } catch (error) {
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return sendFailure(res, 404, 'Role or Permission ID does not exist');
    }
    serverError(res, 'assigning permission', error);
  }
};

export const removePermissionFromRole = async (req, res) => {
  try {
    const { role_id, permission_id } = req.body;
    if (!role_id || !permission_id) return sendFailure(res, 400, LINK_IDS_REQUIRED);

    const [result] = await pool.query(
      'DELETE FROM role_permissions WHERE role_id = ? AND permission_id = ?',
      [role_id, permission_id]
    );
    if (result.affectedRows === 0) {
      return sendFailure(res, 404, 'That permission is not assigned to that role');
    }
    res.json({ success: true, message: 'Permission removed from role successfully' });
  } catch (error) {
    serverError(res, 'removing permission from role', error);
  }
};
