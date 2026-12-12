export type SupportedLocale = "en" | "or";

export interface LocaleOption {
  code: SupportedLocale;
  label: string;
  nativeLabel: string;
  shortLabel: string;
  isDraftTranslation: boolean;
}

export const SUPPORTED_LOCALES: readonly LocaleOption[] = [
  {
    code: "en",
    label: "English",
    nativeLabel: "English",
    shortLabel: "EN",
    isDraftTranslation: false,
  },
  {
    code: "or",
    label: "Odia (Draft)",
    nativeLabel: "ଓଡ଼ିଆ (Draft)",
    shortLabel: "ଓଡ଼ିଆ",
    isDraftTranslation: true,
  },
] as const;

export const DEFAULT_LOCALE: SupportedLocale = "en";
