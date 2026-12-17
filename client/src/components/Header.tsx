import { useState, useEffect } from 'react';
import { UserCircle } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';

const Header = () => {
  const [currentTime, setCurrentTime] = useState(new Date());
  // The signed-in account, so it is clear which login is in use
  const username = useAuthStore((state) => (state.isAuthenticated ? state.user?.username : undefined));
  const roleName = useAuthStore((state) => state.access?.roleName);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const formatTime = (date: Date, timeZone?: string) => {
    const timeString = date.toLocaleTimeString('id-ID', {
      timeZone: timeZone,
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });

    if (timeZone === 'UTC') {
      return `${timeString} UTC`;
    } else {
      const timeZoneName = date.toLocaleTimeString('id-ID', {
        timeZone: timeZone,
        timeZoneName: 'short'
      }).split(' ').pop();
      return `${timeString} ${timeZoneName}`;
    }
  };

  const utcTime = formatTime(currentTime, 'UTC');
  const localTime = formatTime(currentTime);

  return (
    <>
      <header className="bg-white shadow-md fixed top-0 w-full z-50">
        <div className="flex h-12 items-center justify-between pr-4">
          <div className="flex items-center space-x-4 text-xl text-gray-600 px-3 py-1 rounded-lg font-semibold">
            <span>{utcTime}</span>
            <span>|</span>
            <span>{localTime}</span>
          </div>

          {username && (
            <div
              className="flex items-center gap-2 text-sm text-gray-700"
              title={roleName ? `Signed in as ${username} (${roleName})` : `Signed in as ${username}`}
              data-testid="signed-in-user"
            >
              <UserCircle size={22} className="text-gray-500" />
              <span className="font-semibold">{username}</span>
              {roleName && (
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
                  {roleName}
                </span>
              )}
            </div>
          )}
        </div>
      </header>
      <div className="h-12" />
    </>
  );
};

export default Header;
