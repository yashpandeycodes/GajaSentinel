import type { UserRole } from "./roles";

/**
 * Provisional frontend authentication contracts for Milestone 02.
 * Field names and shapes must be aligned with Member 2's backend contract before integration.
 */

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  /** Provisional: division for officers/admins, locality/district for citizens, sector for responders */
  areaLabel?: string;
  initials: string;
  isDemoAccount?: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

/**
 * Provisional citizen registration payload.
 * `phone` and `district` are marked provisional until confirmed by Member 2's backend API.
 * Public registration always creates a CITIZEN account; role cannot be chosen by the client.
 */
export interface RegistrationData {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  confirmPassword: string;
  district?: string;
}

export interface AuthSession {
  user: AuthenticatedUser;
  /** ISO 8601 expiration timestamp if supplied by backend session */
  expiresAt?: string;
  isDemo: boolean;
}

export type AuthenticationStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "expired"
  | "access_denied"
  | "error";

export type AuthenticationErrorCode =
  | "INVALID_CREDENTIALS"
  | "SESSION_EXPIRED"
  | "ACCESS_DENIED"
  | "NETWORK_ERROR"
  | "BACKEND_NOT_CONFIGURED"
  | "VALIDATION_ERROR"
  | "DEMO_DISABLED";

export interface AuthenticationError {
  code: AuthenticationErrorCode;
  message: string;
  fieldErrors?: Record<string, string>;
}

export type AuthResult<TData> =
  | { ok: true; data: TData }
  | { ok: false; error: AuthenticationError };
