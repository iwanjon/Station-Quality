import jwt from 'jsonwebtoken';
import { User, Role, Permission, RolePermission } from '../models/index.js';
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
    const user = await User.findOne({
      attributes: ['user_id'],
      where: { user_id: req.user.userId ?? null, is_active: 1 },
      include: [{ model: Role, as: 'role', attributes: ['role_name'], required: true }],
      raw: true,
      nest: true,
    });
    if (!ADMIN_ROLES.has(user?.role.role_name)) {
      return sendFailure(res, 403, 'Forbidden: administrator access required.');
    }
    next();
  } catch (error) {
    console.error('Admin Check Error:', error);
    sendFailure(res, 500, 'Internal server error');
  }
};

const grantedPermissions = async (roleId, names) => {
  const links = await RolePermission.findAll({
    attributes: ['id'],
    where: { role_id: roleId },
    include: [{
      model: Permission,
      as: 'permission',
      attributes: ['permission_name'],
      where: { permission_name: names },
      required: true,
    }],
    raw: true,
    nest: true,
  });
  return links.map((link) => link.permission.permission_name);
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
      const role = await Role.findOne({ attributes: ['role_name'], where: { role_id: roleId ?? null }, raw: true });

      // Throws, and so answers 500, when the role no longer exists (known bug).
      if (ADMIN_ROLES.has(role.role_name) || names.length === 0) return next();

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
