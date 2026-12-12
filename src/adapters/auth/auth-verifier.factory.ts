import crypto from 'node:crypto';
import type { AppEnv } from '../../config/env';
import {
  AuthVerificationError,
  type AuthenticatedUser,
  type AuthVerifier,
  type UserRole,
} from '../../contracts/auth.contract';

const VALID_ROLES = new Set<UserRole>(['citizen', 'officer', 'responder', 'admin']);

function assertValidUserClaims(raw: Record<string, unknown>): AuthenticatedUser {
  const userId = typeof raw.userId === 'string' ? raw.userId : typeof raw.sub === 'string' ? raw.sub : '';
  const normalizedRole =
    typeof raw.role === 'string' ? (raw.role.trim().toLowerCase() as UserRole) : ('' as UserRole);
  const divisionId =
    typeof raw.divisionId === 'string'
      ? raw.divisionId
      : typeof raw.division === 'string'
        ? raw.division
        : '';
  const responderId =
    typeof raw.responderId === 'string' && raw.responderId.length > 0 ? raw.responderId : undefined;
  const displayName =
    typeof raw.displayName === 'string'
      ? raw.displayName
      : typeof raw.name === 'string'
        ? raw.name
        : undefined;

  if (!userId || !divisionId || !VALID_ROLES.has(normalizedRole)) {
    throw new AuthVerificationError('INVALID_TOKEN', 'Token claims missing required userId, divisionId, or valid role.');
  }

  return { userId, role: normalizedRole, divisionId, responderId, displayName };
}

/**
 * HS256 JWT verifier using Node's built-in crypto so no extra JWT dependency is required.
 * Compatible with standard JWTs issued by Member 2's auth service when AUTH_JWT_SECRET is shared.
 */
export class HmacJwtAuthVerifier implements AuthVerifier {
  constructor(private readonly secret: string) {
    if (!secret || secret.length < 16) {
      throw new Error('HmacJwtAuthVerifier requires a non-empty secret.');
    }
  }

  async verifyToken(token: string): Promise<AuthenticatedUser> {
    if (!token) {
      throw new AuthVerificationError('UNAUTHENTICATED', 'Missing authentication token.');
    }

    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new AuthVerificationError('INVALID_TOKEN', 'Malformed JWT format.');
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts;

    let header: { alg?: string; typ?: string };
    let payload: Record<string, unknown>;
    try {
      header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
      payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    } catch {
      throw new AuthVerificationError('INVALID_TOKEN', 'Invalid JWT encoding.');
    }

    if (header.alg !== 'HS256') {
      throw new AuthVerificationError('INVALID_TOKEN', 'Unsupported JWT algorithm.');
    }

    const expectedSig = crypto
      .createHmac('sha256', this.secret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();

    const actualSig = Buffer.from(encodedSignature, 'base64url');
    if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
      throw new AuthVerificationError('INVALID_TOKEN', 'Invalid JWT signature.');
    }

    if (typeof payload.exp === 'number' && Math.floor(Date.now() / 1000) >= payload.exp) {
      throw new AuthVerificationError('TOKEN_EXPIRED', 'Authentication token has expired.');
    }

    return assertValidUserClaims(payload);
  }
}

/**
 * HTTP introspection verifier that delegates token validation to Member 2's backend.
 */
export class HttpBackendAuthVerifier implements AuthVerifier {
  constructor(private readonly verifyUrl: string) {}

  async verifyToken(token: string): Promise<AuthenticatedUser> {
    if (!token) {
      throw new AuthVerificationError('UNAUTHENTICATED', 'Missing authentication token.');
    }

    let response: Response;
    try {
      response = await fetch(this.verifyUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ token }),
      });
    } catch (error) {
      throw new AuthVerificationError(
        'AUTH_UNAVAILABLE',
        `Unable to reach Member 2 auth verification service: ${(error as Error).message}`,
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new AuthVerificationError('INVALID_TOKEN', 'Backend rejected authentication token.');
    }

    if (!response.ok) {
      throw new AuthVerificationError('AUTH_UNAVAILABLE', `Auth service returned status ${response.status}.`);
    }

    const data = (await response.json()) as Record<string, unknown>;
    return assertValidUserClaims(data);
  }
}

/**
 * Local development & test-only verifier.
 * Accepts tokens formatted as `dev:<base64url-json>` or `dev-token:<userId>:<role>:<divisionId>[:responderId]`.
 * Strictly blocked in NODE_ENV=production by env validation and constructor guard.
 */
export class MockDevAuthVerifier implements AuthVerifier {
  constructor(nodeEnv: AppEnv['NODE_ENV']) {
    if (nodeEnv === 'production') {
      throw new Error('MockDevAuthVerifier cannot be instantiated in production.');
    }
  }

  async verifyToken(token: string): Promise<AuthenticatedUser> {
    if (!token) {
      throw new AuthVerificationError('UNAUTHENTICATED', 'Missing authentication token.');
    }

    if (token.startsWith('dev:')) {
      try {
        const parsed = JSON.parse(Buffer.from(token.slice(4), 'base64url').toString('utf8')) as Record<
          string,
          unknown
        >;
        return assertValidUserClaims(parsed);
      } catch (err) {
        if (err instanceof AuthVerificationError) throw err;
        throw new AuthVerificationError('INVALID_TOKEN', 'Malformed dev token payload.');
      }
    }

    if (token.startsWith('dev-token:')) {
      const [, userId, role, divisionId, responderId] = token.split(':');
      return assertValidUserClaims({ userId, role, divisionId, responderId });
    }

    throw new AuthVerificationError('INVALID_TOKEN', 'Invalid dev token format.');
  }
}

export function createAuthVerifier(env: AppEnv): AuthVerifier {
  switch (env.AUTH_PROVIDER_MODE) {
    case 'hmac': {
      if (!env.AUTH_JWT_SECRET) {
        throw new Error('AUTH_JWT_SECRET is required when AUTH_PROVIDER_MODE=hmac');
      }
      return new HmacJwtAuthVerifier(env.AUTH_JWT_SECRET);
    }
    case 'http': {
      if (!env.AUTH_VERIFY_URL) {
        throw new Error('AUTH_VERIFY_URL is required when AUTH_PROVIDER_MODE=http');
      }
      return new HttpBackendAuthVerifier(env.AUTH_VERIFY_URL);
    }
    case 'mock':
    default:
      return new MockDevAuthVerifier(env.NODE_ENV);
  }
}
