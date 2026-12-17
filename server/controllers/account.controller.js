import { User } from '../models/index.js';
import { isAdminRole } from '../config/roles.js';
import { grantedPermissions } from '../services/access.service.js';
import { sendFailure } from '../utils/response.js';

/**
 * The signed-in user and what they may do, read from the database now, so the client can hide
 * controls the server would refuse. The server still checks every request itself.
 * Administrators get `isAdmin: true` and pass every permission check.
 */
export const getMe = async (req, res) => {
  try {
    const { userId, roleId, roleName } = req.user;
    const user = await User.findByPk(userId, { attributes: ['user_id', 'username', 'email'], raw: true });
    if (!user) return sendFailure(res, 401, 'Invalid or expired token');

    const isAdmin = isAdminRole(roleName);
    res.json({
      success: true,
      data: {
        user: { id: user.user_id, username: user.username, email: user.email, role_id: roleId, role_name: roleName },
        isAdmin,
        permissions: isAdmin ? [] : await grantedPermissions(roleId),
      },
    });
  } catch (error) {
    console.error('Account Error:', error);
    sendFailure(res, 500, 'Internal server error');
  }
};
