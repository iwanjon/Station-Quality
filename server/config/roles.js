// Roles that the application treats specially. Permissions for other roles live in the database.

/** The role created by the seeder and given by `npm run admin:create`. */
export const ADMIN_ROLE = 'administrator';

/** The role id given to newly registered users ("staff" in the seed data). */
export const DEFAULT_ROLE_ID = 2;

// Roles that pass every permission check, recognised by name.
const ADMIN_ROLES = new Set(['admin', 'superadmin', ADMIN_ROLE]);

export const isAdminRole = (roleName) => ADMIN_ROLES.has(roleName);

/**
 * Whether the application depends on the role: deleting or renaming it would remove all admin
 * access or break registration.
 */
export const isProtectedRole = ({ role_id, role_name }) => isAdminRole(role_name) || role_id === DEFAULT_ROLE_ID;
