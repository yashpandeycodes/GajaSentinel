import type { SupportedLocale } from "@/config/locales";

export interface AuthCopyDictionary {
  brandTagline: string;
  editorialHeadline: string;
  editorialSubheadline: string;
  editorialDescription: string;
  login: {
    heading: string;
    subtitle: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    submitLabel: string;
    submittingLabel: string;
    registerPrompt: string;
    registerLinkLabel: string;
  };
  register: {
    heading: string;
    subtitle: string;
    citizenNotice: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    emailLabel: string;
    emailPlaceholder: string;
    phoneLabel: string;
    phonePlaceholder: string;
    districtLabel: string;
    districtPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    confirmPasswordLabel: string;
    confirmPasswordPlaceholder: string;
    submitLabel: string;
    submittingLabel: string;
    loginPrompt: string;
    loginLinkLabel: string;
  };
}

const EN_MESSAGES: AuthCopyDictionary = {
  brandTagline: "Forest Operations & Intelligence",
  editorialHeadline: "Protecting communities.\nPreserving coexistence.",
  editorialSubheadline: "Human-Elephant Conflict Intelligence",
  editorialDescription:
    "A connected platform for wildlife intelligence, community safety and coordinated forest response.",
  login: {
    heading: "Welcome back",
    subtitle: "Sign in to your GajaSentinel account.",
    emailLabel: "Email address",
    emailPlaceholder: "name@forest.gov.in",
    passwordLabel: "Password",
    passwordPlaceholder: "Enter your password",
    submitLabel: "Sign in",
    submittingLabel: "Signing in...",
    registerPrompt: "New community observer?",
    registerLinkLabel: "Register citizen account",
  },
  register: {
    heading: "Create citizen account",
    subtitle:
      "Register to report elephant sightings and receive nearby safety alerts.",
    citizenNotice:
      "Public registration creates citizen accounts only. Forest officer, responder, and administrator access is provisioned by authorised range administration.",
    fullNameLabel: "Full name",
    fullNamePlaceholder: "Enter your full name",
    emailLabel: "Email address",
    emailPlaceholder: "you@example.com",
    phoneLabel: "Phone number (provisional)",
    phonePlaceholder: "+91 98765 43210",
    districtLabel: "District or locality (provisional)",
    districtPlaceholder: "e.g. Dhenkanal · Sadar Block",
    passwordLabel: "Password",
    passwordPlaceholder: "Minimum 8 characters",
    confirmPasswordLabel: "Confirm password",
    confirmPasswordPlaceholder: "Re-enter your password",
    submitLabel: "Create citizen account",
    submittingLabel: "Submitting registration...",
    loginPrompt: "Already have an account?",
    loginLinkLabel: "Sign in",
  },
};

const AUTH_MESSAGES_BY_LOCALE: Record<SupportedLocale, AuthCopyDictionary> = {
  en: EN_MESSAGES,
  // Placeholder fallback until full Odia translation strings are supplied
  or: EN_MESSAGES,
};

export function getAuthMessages(
  locale: SupportedLocale = "en",
): AuthCopyDictionary {
  return AUTH_MESSAGES_BY_LOCALE[locale];
}
