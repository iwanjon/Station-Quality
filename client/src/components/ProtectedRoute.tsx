import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore, type Access } from '../store/useAuthStore';
import axiosServer from '../utilities/AxiosServer';

const ProtectedRoute = () => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const setAccess = useAuthStore((state) => state.setAccess);
  const { pathname } = useLocation();

  // Ask the server what this user may do, on entry and on every page change, so a role
  // changed by an administrator shows without logging in again. A 401 logs out (AxiosServer).
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    axiosServer
      .get<{ data: Omit<Access, 'roleName'> & { user: { role_name: string } } }>('/api/account/me')
      .then((response) => {
        if (cancelled) return;
        const { user, isAdmin, permissions } = response.data.data;
        setAccess({ roleName: user.role_name, isAdmin, permissions });
      })
      .catch(() => {
        // Unknown rights: show no editing controls
        if (!cancelled) setAccess(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, pathname, setAccess]);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
