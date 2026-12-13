import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type SupportedLocale } from "@/config/locales";

export const DEVICE_PREFS_STORAGE_KEY = "gajasentinel.device-prefs.v1";

export interface DevicePreferences {
  locale: SupportedLocale;
  reducedMotion: boolean;
  strongFocusRing: boolean;
}

export const DEFAULT_DEVICE_PREFERENCES: DevicePreferences = {
  locale: DEFAULT_LOCALE,
  reducedMotion: false,
  strongFocusRing: false,
};

const VALID_LOCALES = new Set<SupportedLocale>(
  SUPPORTED_LOCALES.map((item) => item.code),
);

type Listener = () => void;
const listeners = new Set<Listener>();
let cachedClientPrefs: DevicePreferences | null = null;

function sanitizePreferences(raw: unknown): DevicePreferences {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_DEVICE_PREFERENCES;
  }
  const obj = raw as Record<string, unknown>;
  const locale =
    typeof obj.locale === "string" &&
    VALID_LOCALES.has(obj.locale as SupportedLocale)
      ? (obj.locale as SupportedLocale)
      : DEFAULT_LOCALE;
  return {
    locale,
    reducedMotion: Boolean(obj.reducedMotion),
    strongFocusRing: Boolean(obj.strongFocusRing),
  };
}

export function applyDevicePreferencesToDocument(prefs: DevicePreferences): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (prefs.reducedMotion) {
    root.dataset.gsMotion = "reduced";
  } else {
    delete root.dataset.gsMotion;
  }
  if (prefs.strongFocusRing) {
    root.dataset.gsFocus = "enhanced";
  } else {
    delete root.dataset.gsFocus;
  }
}

function readFromStorage(): DevicePreferences {
  if (typeof window === "undefined") {
    return DEFAULT_DEVICE_PREFERENCES;
  }
  try {
    const raw = window.localStorage.getItem(DEVICE_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_DEVICE_PREFERENCES;
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_DEVICE_PREFERENCES;
  }
}

export function getDevicePreferencesSnapshot(): DevicePreferences {
  if (typeof window === "undefined") {
    return DEFAULT_DEVICE_PREFERENCES;
  }
  if (!cachedClientPrefs) {
    cachedClientPrefs = readFromStorage();
    applyDevicePreferencesToDocument(cachedClientPrefs);
  }
  return cachedClientPrefs;
}

export function getServerDevicePreferencesSnapshot(): DevicePreferences {
  return DEFAULT_DEVICE_PREFERENCES;
}

export function updateDevicePreferences(
  patch: Partial<DevicePreferences>,
): DevicePreferences {
  const current = getDevicePreferencesSnapshot();
  const next = sanitizePreferences({ ...current, ...patch });
  cachedClientPrefs = next;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        DEVICE_PREFS_STORAGE_KEY,
        JSON.stringify(next),
      );
    } catch {
      // Ignore storage quota errors in restricted browsing contexts
    }
  }

  applyDevicePreferencesToDocument(next);
  for (const listener of listeners) {
    listener();
  }
  return next;
}

export function resetDevicePreferences(): DevicePreferences {
  cachedClientPrefs = DEFAULT_DEVICE_PREFERENCES;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(DEVICE_PREFS_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors
    }
  }
  applyDevicePreferencesToDocument(DEFAULT_DEVICE_PREFERENCES);
  for (const listener of listeners) {
    listener();
  }
  return DEFAULT_DEVICE_PREFERENCES;
}

export function subscribeDevicePreferences(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
