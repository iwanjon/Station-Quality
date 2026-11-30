// Accounts, roles and permissions.
import { DataTypes as T } from 'sequelize';
import sequelize from '../config/database.js';
import { id } from './columns.js';

export const Role = sequelize.define('roles', {
  role_id: id(),
  role_name: T.STRING(50),
  description: T.STRING(255),
}, { tableName: 'roles' });

export const Permission = sequelize.define('permissions', {
  permission_id: id(),
  permission_name: T.STRING(50),
  description: T.STRING(255),
}, { tableName: 'permissions' });

export const RolePermission = sequelize.define('role_permissions', {
  id: id(),
  role_id: T.INTEGER,
  permission_id: T.INTEGER,
}, { tableName: 'role_permissions' });

export const User = sequelize.define('users', {
  user_id: id(),
  username: T.STRING(50),
  email: T.STRING(100),
  password_hash: T.STRING(255), // bcrypt; never send it to a client
  role_id: T.INTEGER,
  upt_id: T.INTEGER,
  is_active: T.TINYINT,
  created_at: T.DATE,
  updated_at: T.DATE,
  status: T.TINYINT,
}, { tableName: 'users' });

/** Login sessions (services/session.service.js). `token` is a hash of the session id. */
export const RefreshToken = sequelize.define('refresh_tokens', {
  token_id: id(),
  user_id: T.INTEGER,
  token: T.STRING(255),
  expires_at: T.DATE,
  created_at: T.DATE,
}, { tableName: 'refresh_tokens' });
