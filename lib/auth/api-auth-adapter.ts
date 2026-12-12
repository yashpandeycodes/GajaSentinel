import type {
  AuthResult,
  AuthSession,
  LoginCredentials,
  RegistrationData,
} from "@/types";
import type { AuthAdapter } from "./contracts";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ?? "";

/**
 * Production-ready authentication adapter scaffold.
 *
 * Intentionally does NOT invent speculative API paths or store mock tokens.
 * Once Member 2 confirms the backend auth endpoints and cookie/session contract,
 * wire `fetch` calls with `credentials: "include"` here.
 */
export class ApiAuthAdapter implements AuthAdapter {
  public readonly mode = "backend" as const;

  public async login(
    _credentials: LoginCredentials,
  ): Promise<AuthResult<AuthSession>> {
    void _credentials;

    if (!API_BASE_URL) {
      return {
        ok: false,
        error: {
          code: "BACKEND_NOT_CONFIGURED",
          message:
            "Authentication service is not connected yet. Configure NEXT_PUBLIC_API_BASE_URL once the backend auth contract is ready.",
        },
      };
    }

    return {
      ok: false,
      error: {
        code: "BACKEND_NOT_CONFIGURED",
        message:
          "Backend login endpoint mapping is pending Member 2 contract confirmation.",
      },
    };
  }

  public async registerCitizen(
    _payload: RegistrationData,
  ): Promise<AuthResult<{ message: string }>> {
    void _payload;

    if (!API_BASE_URL) {
      return {
        ok: false,
        error: {
          code: "BACKEND_NOT_CONFIGURED",
          message:
            "Citizen registration service is not connected yet. Public registration will be enabled once the backend auth contract is integrated.",
        },
      };
    }

    return {
      ok: false,
      error: {
        code: "BACKEND_NOT_CONFIGURED",
        message:
          "Backend registration endpoint mapping is pending Member 2 contract confirmation.",
      },
    };
  }

  public async getCurrentSession(): Promise<AuthResult<AuthSession | null>> {
    if (!API_BASE_URL) {
      return { ok: true, data: null };
    }

    return { ok: true, data: null };
  }

  public async logout(): Promise<AuthResult<void>> {
    return { ok: true, data: undefined };
  }
}
