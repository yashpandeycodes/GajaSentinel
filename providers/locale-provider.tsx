"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { SupportedLocale } from "@/config/locales";
import {
  applyDevicePreferencesToDocument,
  getDevicePreferencesSnapshot,
  getServerDevicePreferencesSnapshot,
  resetDevicePreferences,
  subscribeDevicePreferences,
  updateDevicePreferences,
  type DevicePreferences,
} from "@/lib/preferences/device-preferences";

export interface LocaleContextValue {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  preferences: DevicePreferences;
  updatePreferences: (patch: Partial<DevicePreferences>) => void;
  resetPreferences: () => void;
}

export const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const preferences = useSyncExternalStore(
    subscribeDevicePreferences,
    getDevicePreferencesSnapshot,
    getServerDevicePreferencesSnapshot,
  );

  useEffect(() => {
    applyDevicePreferencesToDocument(preferences);
  }, [preferences]);

  const setLocale = useCallback((nextLocale: SupportedLocale) => {
    updateDevicePreferences({ locale: nextLocale });
  }, []);

  const updatePreferences = useCallback(
    (patch: Partial<DevicePreferences>) => {
      updateDevicePreferences(patch);
    },
    [],
  );

  const resetPreferences = useCallback(() => {
    resetDevicePreferences();
  }, []);

  const value = useMemo(
    () => ({
      locale: preferences.locale,
      setLocale,
      preferences,
      updatePreferences,
      resetPreferences,
    }),
    [preferences, setLocale, updatePreferences, resetPreferences],
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}
