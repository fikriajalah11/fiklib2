import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from '../types/repository';
import { extractApiError, safeParseJson } from '../utils/http';

interface SetupStatus {
  adminClaimed: boolean;
  hasEnvPasscode: boolean;
}

interface AuthContextValue {
  user: User | null;
  token: string | null;
  setupStatus: SetupStatus;
  isLoading: boolean;
  refreshSetupStatus: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    affiliation?: string;
    department?: string;
  }) => Promise<User>;
  claimAdmin: (payload: {
    name: string;
    email: string;
    password: string;
    passcode?: string;
  }) => Promise<User>;
  updateProfile: (payload: {
    name: string;
    affiliation: string;
    department: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<User>;
  logout: () => void;
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Keep Bearer session token strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [setupStatus, setSetupStatus] = useState<SetupStatus>({
    adminClaimed: true,
    hasEnvPasscode: false,
  });
  const [isLoading, setIsLoading] = useState(true);

  const refreshSetupStatus = useCallback(async () => {
    try {
      const [statusRes, sessionRes] = await Promise.all([
        fetch('/api/auth/setup-status', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        }),
        fetch('/api/auth/session', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        }),
      ]);

      const { data: statusData } = await safeParseJson<SetupStatus>(statusRes);
      if (statusRes.ok && statusData) {
        setSetupStatus(statusData);
      }

      const { data: sessionData } = await safeParseJson<{
        authenticated?: boolean;
        user?: User | null;
        token?: string | null;
      }>(sessionRes);
      if (sessionRes.ok && sessionData?.authenticated && sessionData.user && sessionData.token) {
        setUser(sessionData.user);
        setToken(sessionData.token);
      }
    } catch {
      // Ignore transient network errors on initial check
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSetupStatus();
  }, [refreshSetupStatus]);

  const apiFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const headers = new Headers(options.headers);
      if (!headers.has('Accept')) {
        headers.set('Accept', 'application/json');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url, {
        credentials: 'same-origin',
        ...options,
        headers,
      });
    },
    [token]
  );

  const login = useCallback(async (email: string, password: string) => {
    let res: Response;
    try {
      res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ email: email.trim(), password }),
      });
    } catch {
      throw new Error('Gagal terhubung ke server FikLib. Periksa koneksi internet Anda lalu coba lagi.');
    }

    const { data, rawText } = await safeParseJson<{ token?: string; user?: User; error?: string }>(
      res
    );
    if (!res.ok || !data?.token || !data?.user) {
      throw new Error(
        extractApiError(
          res,
          data as Record<string, unknown> | null,
          rawText,
          'Gagal masuk ke akun.'
        )
      );
    }
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      affiliation?: string;
      department?: string;
    }) => {
      let res: Response;
      try {
        res = await fetch('/api/auth/register', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            ...payload,
            name: payload.name.trim(),
            email: payload.email.trim(),
          }),
        });
      } catch {
        throw new Error('Gagal terhubung ke server FikLib. Periksa koneksi internet Anda lalu coba lagi.');
      }

      const { data, rawText } = await safeParseJson<{ token?: string; user?: User; error?: string }>(
        res
      );
      if (!res.ok || !data?.token || !data?.user) {
        throw new Error(
          extractApiError(
            res,
            data as Record<string, unknown> | null,
            rawText,
            'Registrasi gagal.'
          )
        );
      }
      setToken(data.token);
      setUser(data.user);
      return data.user;
    },
    []
  );

  const claimAdmin = useCallback(
    async (payload: { name: string; email: string; password: string; passcode?: string }) => {
      let res: Response;
      try {
        res = await fetch('/api/auth/claim-admin', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            ...payload,
            name: payload.name.trim(),
            email: payload.email.trim(),
          }),
        });
      } catch {
        throw new Error('Gagal terhubung ke server FikLib. Periksa koneksi internet Anda lalu coba lagi.');
      }

      const { data, rawText } = await safeParseJson<{ token?: string; user?: User; error?: string }>(
        res
      );
      if (!res.ok || !data?.token || !data?.user) {
        throw new Error(
          extractApiError(
            res,
            data as Record<string, unknown> | null,
            rawText,
            'Aktivasi administrator gagal.'
          )
        );
      }
      setToken(data.token);
      setUser(data.user);
      setSetupStatus((prev) => ({ ...prev, adminClaimed: true }));
      return data.user;
    },
    []
  );

  const updateProfile = useCallback(
    async (payload: {
      name: string;
      affiliation: string;
      department: string;
      currentPassword?: string;
      newPassword?: string;
    }) => {
      let res: Response;
      try {
        res = await apiFetch('/api/auth/profile', {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } catch {
        throw new Error('Gagal terhubung ke server FikLib. Periksa koneksi internet Anda lalu coba lagi.');
      }

      const { data, rawText } = await safeParseJson<{ user?: User; error?: string }>(res);
      if (!res.ok || !data?.user) {
        throw new Error(
          extractApiError(
            res,
            data as Record<string, unknown> | null,
            rawText,
            'Gagal memperbarui profil.'
          )
        );
      }
      setUser(data.user);
      return data.user;
    },
    [apiFetch]
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    }).catch(() => {
      // Ignore network errors when clearing session cookie
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        setupStatus,
        isLoading,
        refreshSetupStatus,
        login,
        register,
        claimAdmin,
        updateProfile,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return ctx;
}
