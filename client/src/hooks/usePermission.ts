import { useAuthStore } from '../store/useAuthStore';

/** Permission names the server checks (server/routes, `requirePermissions`). */
export type Permission =
  | 'station:update'
  | 'station:import'
  | 'station_photo:upload'
  | 'station_photo:delete'
  | 'station_document:upload'
  | 'station_document:update'
  | 'station_document:delete'
  | 'station_history:update';

/**
 * Whether the signed-in user may do this, so a page shows the control only then.
 * Administrators may do everything. This only hides controls: the server checks every request.
 */
export const usePermission = (permission: Permission): boolean =>
  useAuthStore((state) => Boolean(state.access?.isAdmin || state.access?.permissions.includes(permission)));
