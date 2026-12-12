import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  AuthenticatedUser,
  AuthResult,
  AuthSession,
  AuthenticationErrorCode,
  LoginCredentials,
  RegistrationData,
  UserRole,
} from "@/types";
import type { AuthAdapter } from "./contracts";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "") ?? "";

const VALID_ROLES = new Set<UserRole>(["CITIZEN", "OFFICER", "RESPONDER", "ADMIN"]);

interface BackendUserDto {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive?: boolean;
}

interface BackendAuthResponse {
  success?: boolean;
  message?: string;
  user?: BackendUserDto;
}

interface BackendResponderMeResponse {
  success?: boolean;
  responder?: {
    designation?: string;
    division?: string;
  };
}

function buildApiUrl(path: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

function computeInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) return "GS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function normalizeUserRole(rawRole: string): UserRole | null {
  const upper = rawRole.trim().toUpperCase() as UserRole;
  return VALID_ROLES.has(upper) ? upper : null;
}

function mapBackendUser(
  dto: BackendUserDto,
  areaLabel?: string,
): AuthenticatedUser | null {
  const role = normalizeUserRole(dto.role);
  if (!role || !dto.id || !dto.email) {
    return null;
  }

  const fullName = dto.name?.trim() || dto.email;
  return {
    id: dto.id,
    fullName,
    email: dto.email,
    role,
    areaLabel,
    initials: computeInitials(fullName),
    isDemoAccount: false,
  };
}

function mapHttpErrorCode(status: number): AuthenticationErrorCode {
  if (status === 401) return "INVALID_CREDENTIALS";
  if (status === 403) return "ACCESS_DENIED";
  if (status === 400 || status === 409) return "VALIDATION_ERROR";
  return "NETWORK_ERROR";
}

async function safeParseJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function fetchResponderAreaLabel(): Promise<string | undefined> {
  try {
    const res = await fetch(buildApiUrl(API_ENDPOINTS.responders.me), {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) return undefined;
    const payload = await safeParseJson<BackendResponderMeResponse>(res);
    const designation = payload?.responder?.designation?.trim();
    const division = payload?.responder?.division?.trim();
    if (designation && division) return `${designation} · ${division}`;
    return division || designation || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Production authentication adapter wired to Member 2's cookie-backed Next.js
 * authentication routes (`/api/v1/auth/*`).
 */
export class ApiAuthAdapter implements AuthAdapter {
  public readonly mode = "backend" as const;

  private async executeSessionPost(
    endpoint: string,
    payloadBody: Record<string, unknown>,
  ): Promise<AuthResult<AuthSession>> {
    try {
      const response = await fetch(buildApiUrl(endpoint), {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payloadBody),
      });

      const payload = await safeParseJson<BackendAuthResponse>(response);

      if (!response.ok || !payload?.success || !payload.user) {
        return {
          ok: false,
          error: {
            code: mapHttpErrorCode(response.status),
            message:
              payload?.message ??
              (response.status === 401
                ? "Invalid email or password."
                : "Unable to sign in right now. Please try again."),
          },
        };
      }

      let areaLabel: string | undefined;
      if (normalizeUserRole(payload.user.role) === "RESPONDER") {
        areaLabel = await fetchResponderAreaLabel();
      }

      const mappedUser = mapBackendUser(payload.user, areaLabel);
      if (!mappedUser) {
        return {
          ok: false,
          error: {
            code: "ACCESS_DENIED",
            message: "Account role is not authorised for workspace access.",
          },
        };
      }

      return {
        ok: true,
        data: {
          user: mappedUser,
          isDemo: false,
        },
      };
    } catch {
      return {
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          message:
            "Unable to reach the authentication service. Check your connection and try again.",
        },
      };
    }
  }

  public async login(
    credentials: LoginCredentials,
  ): Promise<AuthResult<AuthSession>> {
    return this.executeSessionPost(API_ENDPOINTS.auth.login, {
      email: credentials.email.trim().toLowerCase(),
      password: credentials.password,
    });
  }

  public async loginQuickRole(
    role: "CITIZEN" | "OFFICER" | "RESPONDER",
  ): Promise<AuthResult<AuthSession>> {
    return this.executeSessionPost(API_ENDPOINTS.auth.demoLogin, { role });
  }

  public async registerCitizen(
    payload: RegistrationData,
  ): Promise<AuthResult<{ message: string }>> {
    try {
      // Member 2's registerSchema is .strict() and forces role = "CITIZEN" server-side.
      const response = await fetch(buildApiUrl(API_ENDPOINTS.auth.register), {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: payload.fullName.trim(),
          email: payload.email.trim().toLowerCase(),
          password: payload.password,
        }),
      });

      const body = await safeParseJson<BackendAuthResponse>(response);

      if (!response.ok || !body?.success) {
        const message =
          body?.message ??
          "Registration failed. Please check your details and try again.";
        return {
          ok: false,
          error: {
            code: mapHttpErrorCode(response.status),
            message,
            ...(response.status === 409 ? { fieldErrors: { email: message } } : {}),
          },
        };
      }

      return {
        ok: true,
        data: {
          message:
            body.message ??
            "Citizen account created successfully. You can now sign in.",
        },
      };
    } catch {
      return {
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          message:
            "Unable to reach the registration service. Check your connection and try again.",
        },
      };
    }
  }

  public async getCurrentSession(): Promise<AuthResult<AuthSession | null>> {
    try {
      const response = await fetch(buildApiUrl(API_ENDPOINTS.auth.me), {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      if (response.status === 401) {
        return { ok: true, data: null };
      }

      const payload = await safeParseJson<BackendAuthResponse>(response);

      if (!response.ok || !payload?.success || !payload.user) {
        return {
          ok: false,
          error: {
            code: mapHttpErrorCode(response.status),
            message: payload?.message ?? "Failed to verify current session.",
          },
        };
      }

      if (payload.user.isActive === false) {
        return {
          ok: false,
          error: {
            code: "ACCESS_DENIED",
            message: "This account has been deactivated.",
          },
        };
      }

      let areaLabel: string | undefined;
      if (normalizeUserRole(payload.user.role) === "RESPONDER") {
        areaLabel = await fetchResponderAreaLabel();
      }

      const mappedUser = mapBackendUser(payload.user, areaLabel);
      if (!mappedUser) {
        return { ok: true, data: null };
      }

      return {
        ok: true,
        data: {
          user: mappedUser,
          isDemo: false,
        },
      };
    } catch {
      return {
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          message:
            "Unable to verify your session right now. Please refresh or sign in again.",
        },
      };
    }
  }

  public async logout(): Promise<AuthResult<void>> {
    try {
      await fetch(buildApiUrl(API_ENDPOINTS.auth.logout), {
        method: "POST",
        credentials: "include",
      });
    } catch {
      // Clear local client state even if the network request fails transiently.
    }

    return { ok: true, data: undefined };
  }
}
