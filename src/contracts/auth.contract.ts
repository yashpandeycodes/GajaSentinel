export type UserRole = 'citizen' | 'officer' | 'responder' | 'admin';

export interface AuthenticatedUser {
  userId: string;
  role: UserRole;
  divisionId: string;
  /** Present only when the user is linked to a registered field responder/patrol unit. */
  responderId?: string;
  displayName?: string;
}

export class AuthVerificationError extends Error {
  public readonly code: 'UNAUTHENTICATED' | 'INVALID_TOKEN' | 'TOKEN_EXPIRED' | 'AUTH_UNAVAILABLE';

  constructor(
    code: 'UNAUTHENTICATED' | 'INVALID_TOKEN' | 'TOKEN_EXPIRED' | 'AUTH_UNAVAILABLE',
    message: string,
  ) {
    super(message);
    this.name = 'AuthVerificationError';
    this.code = code;
  }
}

/**
 * Contract owned by Member 2 (Auth & Main Backend), consumed by Member 3's
 * Socket.IO handshake middleware.
 */
export interface AuthVerifier {
  verifyToken(token: string): Promise<AuthenticatedUser>;
}
