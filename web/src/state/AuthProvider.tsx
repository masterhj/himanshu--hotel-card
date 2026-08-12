import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { apiFetch, refreshAccessToken, setAccessToken } from '../lib/apiClient';
import type { StaffUser } from '../api/types';

type AuthValue = {
  user: StaffUser | null;
  restoring: boolean;
  signIn: (credentials: { restaurantSlug: string; email: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const restored = await refreshAccessToken();

      if (!cancelled && restored) {
        try {
          setUser(await apiFetch<StaffUser>('/api/auth/me', { auth: true }));
        } catch {
          setUser(null);
        }
      }

      if (!cancelled) setRestoring(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback<AuthValue['signIn']>(async (credentials) => {
    const response = await apiFetch<{ accessToken: string; user: StaffUser }>('/api/auth/login', {
      method: 'POST',
      body: credentials,
    });

    setAccessToken(response.accessToken);
    setUser(response.user);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await apiFetch<void>('/api/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, restoring, signIn, signOut }),
    [user, restoring, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside an AuthProvider');
  return context;
}
