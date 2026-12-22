import { create } from 'zustand';
import type { User } from '@/domain/entities';
import { clearSession } from '@/lib/session';

export type AuthStatus = 'loading' | 'ready';

interface AuthState {
  user: User | null;
  status: AuthStatus;
  signIn: (user: User) => void;
  updateUser: (user: User) => void;
  finishBootstrap: () => void;
  signOut: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  status: 'loading',
  signIn: (user) => set({ user }),
  updateUser: (user) => set({ user }),
  finishBootstrap: () => set({ status: 'ready' }),
  signOut: () => {
    clearSession();
    set({ user: null });
  },
}));

export function useCurrentUser(): User {
  const user = useAuthStore((state) => state.user);
  if (!user) throw new Error('useCurrentUser must be used within an authenticated route');
  return user;
}
