"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import {
  LOCALE_OPTIONS,
  translate,
  translatePriority,
  translateProcessingState,
  translateRole,
  translateStatus,
  type AppLocale,
  type TranslationKey,
} from "@/lib/i18n";

const STORAGE_KEY = "complaintdesk_lang";

interface LanguageContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  tStatus: (status: string) => string;
  tPriority: (priority: string | null) => string;
  tProcessing: (state: string) => string;
  tRole: (role: string) => string;
}

const DEFAULT_VALUE: LanguageContextValue = {
  locale: "en",
  setLocale: () => {},
  t: (key, vars) => translate("en", key, vars),
  tStatus: (status) => translateStatus("en", status),
  tPriority: (priority) => translatePriority("en", priority),
  tProcessing: (state) => translateProcessingState("en", state),
  tRole: (role) => translateRole("en", role),
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function isSupportedLocale(value: string | null): value is AppLocale {
  return value !== null && LOCALE_OPTIONS.some((item) => item.code === value);
}

/** Provides multilingual UI translations and persisted language selection across customer & admin routes. */
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>("en");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isSupportedLocale(saved)) {
        setLocaleState(saved);
        document.documentElement.lang = saved;
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
    }
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, vars) => translate(locale, key, vars),
      tStatus: (status) => translateStatus(locale, status),
      tPriority: (priority) => translatePriority(locale, priority),
      tProcessing: (state) => translateProcessingState(locale, state),
      tRole: (role) => translateRole(locale, role),
    }),
    [locale, setLocale],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

/** Returns current interface language state and translation helpers (falls back safely to English). */
export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext) ?? DEFAULT_VALUE;
}
