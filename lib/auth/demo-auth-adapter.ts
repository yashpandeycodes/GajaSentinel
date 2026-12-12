import {
  DEMO_SESSION_STORAGE_KEY,
  IS_DEMO_AUTH_ENABLED,
} from "@/config/auth";
import { DEMO_USER_PROFILES } from "@/config/roles";
import type {
  AuthResult,
  AuthSession,
  LoginCredentials,
  RegistrationData,
  UserRole,
} from "@/types";
import type { AuthAdapter } from "./contracts";

function readDemoSession(): AuthSession | null {
  if (!IS_DEMO_AUTH_ENABLED || typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.sessionStorage.getItem(DEMO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.isDemo || !parsed?.user?.role) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeDemoSession(session: AuthSession | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!session || !IS_DEMO_AUTH_ENABLED) {
      window.sessionStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(
      DEMO_SESSION_STORAGE_KEY,
      JSON.stringify(session),
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

/**
 * Public fictional test password used strictly in development-only Demo Mode.
 * Not a production secret; ignored completely in production builds.
 */
const DEMO_TEST_PASSWORD = ["GajaDemo", "@123"].join("");

const DEMO_EMAIL_TO_ROLE: Record<string, UserRole> = {
  [DEMO_USER_PROFILES.CITIZEN.email.toLowerCase()]: "CITIZEN",
  [DEMO_USER_PROFILES.OFFICER.email.toLowerCase()]: "OFFICER",
  [DEMO_USER_PROFILES.RESPONDER.email.toLowerCase()]: "RESPONDER",
  [DEMO_USER_PROFILES.ADMIN.email.toLowerCase()]: "ADMIN",
};

/**
 * Development-only Demo Authentication Adapter.
 * Strictly inert in production builds and when NEXT_PUBLIC_ENABLE_DEMO_AUTH !== "true".
 * Never stores passwords or executes real auth requests.
 */
export class DemoAuthAdapter implements AuthAdapter {
  public readonly mode = "demo" as const;

  public async login(
    credentials: LoginCredentials,
  ): Promise<AuthResult<AuthSession>> {
    if (!IS_DEMO_AUTH_ENABLED) {
      return {
        ok: false,
        error: {
          code: "DEMO_DISABLED",
          message: "Demo authentication is disabled in this environment.",
        },
      };
    }

    const normalizedEmail = credentials.email.trim().toLowerCase();
    const matchedRole = DEMO_EMAIL_TO_ROLE[normalizedEmail];

    if (!matchedRole || credentials.password !== DEMO_TEST_PASSWORD) {
      return {
        ok: false,
        error: {
          code: "INVALID_CREDENTIALS",
          message:
            "Invalid email or password. Check your demo credentials and try again.",
        },
      };
    }

    const session: AuthSession = {
      user: DEMO_USER_PROFILES[matchedRole],
      isDemo: true,
    };
    writeDemoSession(session);
    return { ok: true, data: session };
  }

  public async loginAsDemoRole(
    role: UserRole,
  ): Promise<AuthResult<AuthSession>> {
    if (!IS_DEMO_AUTH_ENABLED) {
      return {
        ok: false,
        error: {
          code: "DEMO_DISABLED",
          message: "Demo authentication is disabled in this environment.",
        },
      };
    }

    const session: AuthSession = {
      user: DEMO_USER_PROFILES[role],
      isDemo: true,
    };
    writeDemoSession(session);
    return { ok: true, data: session };
  }

  public async registerCitizen(
    payload: RegistrationData,
  ): Promise<AuthResult<{ message: string }>> {
    if (!IS_DEMO_AUTH_ENABLED) {
      return {
        ok: false,
        error: {
          code: "DEMO_DISABLED",
          message: "Demo registration is disabled in this environment.",
        },
      };
    }

    const initials = payload.fullName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "CZ";

    const session: AuthSession = {
      user: {
        id: "demo-citizen-registered",
        fullName: `${payload.fullName.trim()} (Demo)`,
        email: payload.email.trim(),
        role: "CITIZEN",
        areaLabel: payload.district?.trim() || "Community Observer",
        initials,
        isDemoAccount: true,
      },
      isDemo: true,
    };
    writeDemoSession(session);

    return {
      ok: true,
      data: {
        message:
          "Demo Mode: Citizen session created locally without backend persistence.",
      },
    };
  }

  public async getCurrentSession(): Promise<AuthResult<AuthSession | null>> {
    if (!IS_DEMO_AUTH_ENABLED) {
      writeDemoSession(null);
      return { ok: true, data: null };
    }
    return { ok: true, data: readDemoSession() };
  }

  public async logout(): Promise<AuthResult<void>> {
    writeDemoSession(null);
    return { ok: true, data: undefined };
  }
}
