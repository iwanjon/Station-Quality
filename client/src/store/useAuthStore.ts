import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface User {
  id: number;
  username: string;
  email: string;
  role_id: number;
}

interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  login: (user: User) => void; // Removed token parameter
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      user: null,

      // Removed token from the set function
      login: (user) => set({ isAuthenticated: true, user }),

      logout: () => set({ isAuthenticated: false, user: null }),
    }),
    {
      name: 'auth-storage',
    }
  )
);
