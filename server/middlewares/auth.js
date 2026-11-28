import jwt from 'jsonwebtoken';
import pool from '../config/database.js';
import { JWT_SECRET } from '../config/env.js';
import { sendFailure } from '../utils/response.js';

// Roles that pass every permission check, recognised by name.
const ADMIN_ROLES = new Set(['admin', 'superadmin', 'administrator']);

/** Requires a valid session cookie and exposes its payload as `req.user`. */
export const requireAuth = (req, res, next) => {
  const token = req.cookies?.token;
  if (!token) return sendFailure(res, 401, 'No token provided');

  try {
    req.user = jwt.verify(token, JWT_SECRET);
  } catch {
    return sendFailure(res, 401, 'Invalid or expired token');
  }
  next();
};

/**
 * Requires an active administrator. Use after `requireAuth`.
 * Reads the database rather than the token, so demoted or disabled accounts lose access at once.
 */
export const requireAdmin = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT r.role_name
       FROM users u
       INNER JOIN roles r ON r.role_id = u.role_id
       WHERE u.user_id = ? AND u.is_active = 1`,
      [req.user.userId]
    );
    if (!ADMIN_ROLES.has(rows[0]?.role_name)) {
      return sendFailure(res, 403, 'Forbidden: administrator access required.');
    }
    next();
  } catch (error) {
    console.error('Admin Check Error:', error);
    sendFailure(res, 500, 'Internal server error');
  }
};

const grantedPermissions = async (roleId, names) => {
  const placeholders = names.map(() => '?').join(', ');
  const [rows] = await pool.query(
    `SELECT p.permission_name
     FROM role_permissions rp
     INNER JOIN permissions p ON rp.permission_id = p.permission_id
     WHERE rp.role_id = ? AND p.permission_name IN (${placeholders})`,
    [roleId, ...names]
  );
  return rows.map((row) => row.permission_name);
};

/**
 * Requires permissions for the signed-in user's role. Use after `requireAuth`.
 * @param {string|string[]} requiredPermissions
 * @param {boolean} requireAll  true: every permission is needed. false: any one is enough.
 */
export const requirePermissions = (requiredPermissions, requireAll = true) => {
  const names = [requiredPermissions].flat();

  return async (req, res, next) => {
    try {
      const { roleId } = req.user;
      const [roles] = await pool.query('SELECT role_name FROM roles WHERE role_id = ?', [roleId]);

      // Throws, and so answers 500, when the role no longer exists (known bug).
      if (ADMIN_ROLES.has(roles[0].role_name) || names.length === 0) return next();

      const granted = await grantedPermissions(roleId, names);
      const allowed = requireAll
        ? names.every((name) => granted.includes(name))
        : granted.length > 0;
      if (allowed) return next();

      console.error('Permission denied for role', roleId, names);
      sendFailure(res, 403, requireAll
        ? 'Forbidden: You are missing required permissions.'
        : 'Forbidden: You do not have any of the required permissions.');
    } catch (error) {
      console.error('Permission Check Error:', error);
      sendFailure(res, 500, 'Internal server error');
    }
  };
};
