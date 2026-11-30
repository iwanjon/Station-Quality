import jwt from 'jsonwebtoken';
import { Permission, RolePermission } from '../models/index.js';
import { JWT_SECRET } from '../config/env.js';
import { isAdminRole } from '../config/roles.js';
import { findSessionUser } from '../services/session.service.js';
import { sendFailure } from '../utils/response.js';

/**
 * Requires a valid token whose session is still open.
 * Sets `req.user` to `{ userId, roleId, roleName }` as they are in the database now.
 */
export const requireAuth = async (req, res, next) => {
  const token = req.cookies?.token;
  if (!token) return sendFailure(res, 401, 'No token provided');

  const rejected = () => sendFailure(res, 401, 'Invalid or expired token');
  let claims;
  try {
    claims = jwt.verify(token, JWT_SECRET);
  } catch {
    return rejected();
  }

  try {
    const user = await findSessionUser(claims.sid, claims.userId);
    if (!user) return rejected();
    req.user = user;
    next();
  } catch (error) {
    console.error('Session Check Error:', error);
    sendFailure(res, 500, 'Internal server error');
  }
};

/** Requires an administrator. Use after `requireAuth`. */
export const requireAdmin = (req, res, next) => {
  if (!isAdminRole(req.user.roleName)) {
    return sendFailure(res, 403, 'Forbidden: administrator access required.');
  }
  next();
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
 * Administrators pass every check.
 * @param {string|string[]} requiredPermissions
 * @param {boolean} requireAll  true: every permission is needed. false: any one is enough.
 */
export const requirePermissions = (requiredPermissions, requireAll = true) => {
  const names = [requiredPermissions].flat();

  return async (req, res, next) => {
    try {
      const { roleId, roleName } = req.user;
      if (isAdminRole(roleName) || names.length === 0) return next();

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
