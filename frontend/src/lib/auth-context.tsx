"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

import { authApi, readCsrfCookie, refreshSessionTokens, setSessionTokens } from "./api-client";
import { useTheme } from "./theme-context";
import type { AuthPortalMode, ThemePreference, User } from "./types";

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string, portal?: AuthPortalMode) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  completeOAuthRefresh: () => Promise<User | null>;
  updateUserProfile: (payload: {
    name?: string;
    theme_preference?: ThemePreference;
  }) => Promise<User>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { setPreference } = useTheme();

  const applyUserTheme = useCallback(
    (u: User | null) => {
      if (u && (u.theme_preference === "light" || u.theme_preference === "dark")) {
        setPreference(u.theme_preference);
      }
    },
    [setPreference],
  );

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const csrfCookie = readCsrfCookie();
        if (!csrfCookie) {
          if (active) {
            setUser(null);
            setIsLoading(false);
          }
          return;
        }
        const refreshed = await refreshSessionTokens();
        if (active) {
          const nextUser = refreshed ? refreshed.user : null;
          setUser(nextUser);
          applyUserTheme(nextUser);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, [applyUserTheme]);

  const login = useCallback(
    async (email: string, password: string, portal?: AuthPortalMode): Promise<User> => {
      const res = await authApi.login(email, password, portal);
      setUser(res.user);
      applyUserTheme(res.user);
      return res.user;
    },
    [applyUserTheme],
  );

  const register = useCallback(
    async (name: string, email: string, password: string): Promise<User> => {
      const res = await authApi.register(name, email, password);
      setUser(res.user);
      applyUserTheme(res.user);
      return res.user;
    },
    [applyUserTheme],
  );

  const completeOAuthRefresh = useCallback(async (): Promise<User | null> => {
    const refreshed = await refreshSessionTokens();
    const nextUser = refreshed ? refreshed.user : null;
    setUser(nextUser);
    applyUserTheme(nextUser);
    return nextUser;
  }, [applyUserTheme]);

  const logout = useCallback(async (): Promise<void> => {
    await authApi.logout();
    setSessionTokens(null, null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async (): Promise<void> => {
    const current = await authApi.me();
    setUser(current);
    applyUserTheme(current);
  }, [applyUserTheme]);

  const updateUserProfile = useCallback(
    async (payload: { name?: string; theme_preference?: ThemePreference }): Promise<User> => {
      const updated = await authApi.updateProfile(payload);
      setUser(updated);
      if (payload.theme_preference) {
        setPreference(payload.theme_preference);
      }
      return updated;
    },
    [setPreference],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        register,
        logout,
        refreshUser,
        completeOAuthRefresh,
        updateUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
