import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface User {
  id: number;
  username: string;
  email: string;
  role_id: number;
}

/** What the signed-in user may do, as GET /api/account/me answers it. */
export interface Access {
  /** The role's name now, e.g. "administrator" or "staff" */
  roleName: string;
  isAdmin: boolean;
  permissions: string[];
}

interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  /** Null until the server has answered: no editing controls are shown meanwhile. */
  access: Access | null;
  login: (user: User) => void; // The token travels only in the httpOnly cookie
  setAccess: (access: Access | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      user: null,
      access: null,

      login: (user) => set({ isAuthenticated: true, user, access: null }),

      setAccess: (access) => set({ access }),

      logout: () => set({ isAuthenticated: false, user: null, access: null }),
    }),
    {
      name: 'auth-storage',
    }
  )
);
