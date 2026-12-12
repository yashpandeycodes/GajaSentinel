import type {
  AuthResult,
  AuthSession,
  LoginCredentials,
  RegistrationData,
} from "@/types";

/**
 * Frontend Authentication Adapter Contract.
 *
 * Integration notes for Member 2 (Backend):
 * 1. Session transport should use HTTP-only secure cookies (preferred) so the frontend
 *    never stores raw JWTs or credentials in localStorage.
 * 2. Login should return `{ user: AuthenticatedUser, expiresAt?: string }` on 200 OK,
 *    and clear error codes on 401/403.
 * 3. Public registration endpoint must force role = "CITIZEN" server-side and ignore
 *    any client-supplied privileged role.
 * 4. Logout endpoint should invalidate the server session / clear auth cookies.
 * 5. Role values must match or map cleanly to: "CITIZEN" | "OFFICER" | "RESPONDER" | "ADMIN".
 */
export interface AuthAdapter {
  readonly mode: "backend" | "demo";
  login(credentials: LoginCredentials): Promise<AuthResult<AuthSession>>;
  loginQuickRole?(
    role: "CITIZEN" | "OFFICER" | "RESPONDER",
  ): Promise<AuthResult<AuthSession>>;
  registerCitizen(
    payload: RegistrationData,
  ): Promise<AuthResult<{ message: string }>>;
  getCurrentSession(): Promise<AuthResult<AuthSession | null>>;
  logout(): Promise<AuthResult<void>>;
}
