import { useCallback, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { StationSidebar, type MenuItem } from '@bmkg/station-sidebar';
import { useAuthStore } from '../store/useAuthStore';
import axiosServer from '../utilities/AxiosServer';
import { WAVEFORM_VIEWER_URL, toWaveformMode } from '../config/microFrontends';

// The sidebar, its menu and its look come from the shared package
// packages/station-sidebar (also used by the waveform viewer). To change the
// menu, edit packages/station-sidebar/src/menu.js.

const APP_URLS = {
  'waveform-viewer': WAVEFORM_VIEWER_URL,
  'inventaris-alat': import.meta.env.VITE_INVENTARIS_ALAT_URL || '',
};

// The fixed header above the sidebar is 3rem (48px) high.
const SIDEBAR_STYLE = { '--ss-top': '3rem' };

const Sidebar: React.FC = () => {
  const [open, setOpen] = useState<boolean>(
    () => localStorage.getItem('sidebar-open') === 'true'
  );

  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const logout = useAuthStore((state) => state.logout);

  const changeOpen = useCallback((value: boolean) => {
    setOpen(value);
    localStorage.setItem('sidebar-open', String(value));
  }, []);

  const handleLogout = async () => {
    try {
      // Tell the backend to clear the httpOnly cookie
      await axiosServer.post('/api/user/logout');
    } catch (error) {
      console.error('Failed to logout on server:', error);
    } finally {
      logout();
      navigate('/login');
    }
  };

  const isActive = (item: MenuItem) => {
    if (item.app !== 'station-quality') return false;
    if (item.mode) {
      return (
        pathname === '/waveform-viewer' &&
        toWaveformMode(new URLSearchParams(search).get('mode')) === item.mode
      );
    }
    return pathname === item.path;
  };

  return (
    <StationSidebar
      app="station-quality"
      appUrls={APP_URLS}
      open={open}
      onOpenChange={changeOpen}
      isActive={isActive}
      onNavigate={(item, event) => {
        // Our own pages: change route without reloading the app.
        if (item.app === 'station-quality' && item.path) {
          event.preventDefault();
          navigate(item.path);
        }
      }}
      footerItems={[
        { label: 'Logout', icon: 'logout', onClick: handleLogout, tone: 'danger' },
      ]}
      style={SIDEBAR_STYLE}
    />
  );
};

export default Sidebar;
