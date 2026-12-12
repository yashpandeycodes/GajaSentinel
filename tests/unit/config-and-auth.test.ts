import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAuthVerifier,
  HmacJwtAuthVerifier,
  HttpBackendAuthVerifier,
  MockDevAuthVerifier,
} from '../../src/adapters/auth/auth-verifier.factory';
import { loadEnv } from '../../src/config/env';
import { AuthVerificationError } from '../../src/contracts/auth.contract';

const VALID_SECRET = 'super-secret-jwt-key-at-least-32-chars-long';

function signHs256Jwt(
  payload: Record<string, unknown>,
  secret: string,
  header: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' },
): string {
  const encodedHeader = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

describe('Config (loadEnv) and Auth Verifiers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('loadEnv', () => {
    it('loads valid development defaults when overrides are clean', () => {
      const env = loadEnv({
        NODE_ENV: 'test',
        AUTH_PROVIDER_MODE: 'mock',
        AUTH_JWT_SECRET: undefined,
        AUTH_VERIFY_URL: '',
        ROUTING_PROVIDER_MODE: 'straight_line',
        ROUTING_BASE_URL: '',
      });

      expect(env.NODE_ENV).toBe('test');
      expect(env.AUTH_PROVIDER_MODE).toBe('mock');
      expect(env.ROUTING_PROVIDER_MODE).toBe('straight_line');
      expect(env.GPS_MAX_ACCURACY_METERS).toBe(150);
    });

    it('rejects AUTH_PROVIDER_MODE=mock in production', () => {
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          AUTH_PROVIDER_MODE: 'mock',
        }),
      ).toThrow(/AUTH_PROVIDER_MODE=mock is strictly forbidden in production/i);
    });

    it('enforces >= 32 non-placeholder char AUTH_JWT_SECRET for hmac in production', () => {
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          AUTH_PROVIDER_MODE: 'hmac',
          AUTH_JWT_SECRET: 'too-short-secret',
        }),
      ).toThrow(/AUTH_JWT_SECRET must be at least 32/i);

      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          AUTH_PROVIDER_MODE: 'hmac',
          AUTH_JWT_SECRET: undefined,
        }),
      ).toThrow(/AUTH_JWT_SECRET must be at least 32/i);

      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          AUTH_PROVIDER_MODE: 'hmac',
          AUTH_JWT_SECRET: 'replace-with-a-real-secret-over-32-chars',
        }),
      ).toThrow(/AUTH_JWT_SECRET must be at least 32/i);

      const validProd = loadEnv({
        NODE_ENV: 'production',
        AUTH_PROVIDER_MODE: 'hmac',
        AUTH_JWT_SECRET: VALID_SECRET,
        ROUTING_PROVIDER_MODE: 'straight_line',
      });
      expect(validProd.AUTH_JWT_SECRET).toBe(VALID_SECRET);
    });

    it('requires AUTH_VERIFY_URL when AUTH_PROVIDER_MODE=http in production', () => {
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          AUTH_PROVIDER_MODE: 'http',
          AUTH_VERIFY_URL: '',
        }),
      ).toThrow(/AUTH_VERIFY_URL is required/i);

      const validHttp = loadEnv({
        NODE_ENV: 'production',
        AUTH_PROVIDER_MODE: 'http',
        AUTH_VERIFY_URL: 'https://auth.gajasentinel.example/verify',
        ROUTING_PROVIDER_MODE: 'straight_line',
      });
      expect(validHttp.AUTH_VERIFY_URL).toBe('https://auth.gajasentinel.example/verify');
    });

    it('requires ROUTING_BASE_URL when ROUTING_PROVIDER_MODE=osrm', () => {
      expect(() =>
        loadEnv({
          NODE_ENV: 'development',
          AUTH_PROVIDER_MODE: 'mock',
          ROUTING_PROVIDER_MODE: 'osrm',
          ROUTING_BASE_URL: '',
        }),
      ).toThrow(/ROUTING_BASE_URL is required when ROUTING_PROVIDER_MODE=osrm/i);

      expect(() =>
        loadEnv({
          NODE_ENV: 'development',
          AUTH_PROVIDER_MODE: 'mock',
          ROUTING_PROVIDER_MODE: 'osrm',
          ROUTING_BASE_URL: undefined,
        }),
      ).toThrow(/ROUTING_BASE_URL is required when ROUTING_PROVIDER_MODE=osrm/i);

      const validOsrm = loadEnv({
        NODE_ENV: 'development',
        AUTH_PROVIDER_MODE: 'mock',
        ROUTING_PROVIDER_MODE: 'osrm',
        ROUTING_BASE_URL: 'http://localhost:5000',
      });
      expect(validOsrm.ROUTING_BASE_URL).toBe('http://localhost:5000');
    });
  });

  describe('HmacJwtAuthVerifier', () => {
    it('rejects secrets shorter than 16 characters', () => {
      expect(() => new HmacJwtAuthVerifier('')).toThrow();
      expect(() => new HmacJwtAuthVerifier('short-secret')).toThrow();
    });

    it('verifies a valid HS256 JWT and maps claims (including sub fallback)', async () => {
      const verifier = new HmacJwtAuthVerifier(VALID_SECRET);
      const futureExp = Math.floor(Date.now() / 1000) + 3600;
      const token = signHs256Jwt(
        {
          sub: 'user-resp-101',
          role: 'responder',
          divisionId: 'div-similipal',
          responderId: 'resp-alpha-1',
          displayName: 'Alpha Squad Lead',
          exp: futureExp,
        },
        VALID_SECRET,
      );

      const user = await verifier.verifyToken(token);
      expect(user).toEqual({
        userId: 'user-resp-101',
        role: 'responder',
        divisionId: 'div-similipal',
        responderId: 'resp-alpha-1',
        displayName: 'Alpha Squad Lead',
      });
    });

    it('accepts uppercase Member 2 role enums and division/name claim aliases', async () => {
      const verifier = new HmacJwtAuthVerifier(VALID_SECRET);
      const token = signHs256Jwt(
        {
          sub: 'user-off-202',
          role: 'OFFICER',
          division: 'div-dhenkanal',
          name: 'Range Officer',
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        VALID_SECRET,
      );

      const user = await verifier.verifyToken(token);
      expect(user).toEqual({
        userId: 'user-off-202',
        role: 'officer',
        divisionId: 'div-dhenkanal',
        responderId: undefined,
        displayName: 'Range Officer',
      });
    });

    it('rejects missing token with UNAUTHENTICATED', async () => {
      const verifier = new HmacJwtAuthVerifier(VALID_SECRET);
      await expect(verifier.verifyToken('')).rejects.toMatchObject({
        name: 'AuthVerificationError',
        code: 'UNAUTHENTICATED',
      });
    });

    it('rejects expired JWT with TOKEN_EXPIRED', async () => {
      const verifier = new HmacJwtAuthVerifier(VALID_SECRET);
      const pastExp = Math.floor(Date.now() / 1000) - 10;
      const token = signHs256Jwt(
        {
          userId: 'user-1',
          role: 'officer',
          divisionId: 'div-similipal',
          exp: pastExp,
        },
        VALID_SECRET,
      );

      await expect(verifier.verifyToken(token)).rejects.toSatisfy(
        (err: unknown) =>
          err instanceof AuthVerificationError && err.code === 'TOKEN_EXPIRED',
      );
    });

    it('rejects tampered signature or wrong signing secret with INVALID_TOKEN', async () => {
      const verifier = new HmacJwtAuthVerifier(VALID_SECRET);
      const validToken = signHs256Jwt(
        {
          userId: 'user-1',
          role: 'officer',
          divisionId: 'div-similipal',
          exp: Math.floor(Date.now() / 1000) + 600,
        },
        VALID_SECRET,
      );

      const parts = validToken.split('.');
      const tamperedPayload = Buffer.from(
        JSON.stringify({
          userId: 'user-1',
          role: 'admin',
          divisionId: 'div-similipal',
          exp: Math.floor(Date.now() / 1000) + 600,
        }),
        'utf8',
      ).toString('base64url');
      const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

      await expect(verifier.verifyToken(tamperedToken)).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });

      const wrongSecretToken = signHs256Jwt(
        {
          userId: 'user-1',
          role: 'officer',
          divisionId: 'div-similipal',
        },
        'completely-different-secret-key-over-32-chars',
      );

      await expect(verifier.verifyToken(wrongSecretToken)).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });
    });

    it('rejects unsupported algorithms, malformed tokens, and missing/invalid claims with INVALID_TOKEN', async () => {
      const verifier = new HmacJwtAuthVerifier(VALID_SECRET);

      await expect(verifier.verifyToken('not-a-jwt')).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });

      const rs256Token = signHs256Jwt(
        { userId: 'u1', role: 'officer', divisionId: 'div-1' },
        VALID_SECRET,
        { alg: 'RS256', typ: 'JWT' },
      );
      await expect(verifier.verifyToken(rs256Token)).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });

      const missingDivision = signHs256Jwt(
        { userId: 'u1', role: 'officer' },
        VALID_SECRET,
      );
      await expect(verifier.verifyToken(missingDivision)).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });

      const missingUserId = signHs256Jwt(
        { role: 'officer', divisionId: 'div-1' },
        VALID_SECRET,
      );
      await expect(verifier.verifyToken(missingUserId)).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });

      const invalidRole = signHs256Jwt(
        { userId: 'u1', role: 'superadmin', divisionId: 'div-1' },
        VALID_SECRET,
      );
      await expect(verifier.verifyToken(invalidRole)).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });
    });
  });

  describe('MockDevAuthVerifier', () => {
    it('blocks instantiation in production', () => {
      expect(() => new MockDevAuthVerifier('production')).toThrow(
        /cannot be instantiated in production/i,
      );
    });

    it('decodes dev:<base64url> tokens', async () => {
      const verifier = new MockDevAuthVerifier('test');
      const payload = {
        userId: 'user-off-1',
        role: 'officer',
        divisionId: 'div-dhenkanal',
        displayName: 'Range Officer',
      };
      const token = `dev:${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`;

      const user = await verifier.verifyToken(token);
      expect(user).toEqual({
        userId: 'user-off-1',
        role: 'officer',
        divisionId: 'div-dhenkanal',
        responderId: undefined,
        displayName: 'Range Officer',
      });
    });

    it('decodes dev-token:<userId>:<role>:<divisionId>[:responderId] tokens', async () => {
      const verifier = new MockDevAuthVerifier('development');

      const responderUser = await verifier.verifyToken(
        'dev-token:user-r1:responder:div-similipal:resp-1',
      );
      expect(responderUser).toEqual({
        userId: 'user-r1',
        role: 'responder',
        divisionId: 'div-similipal',
        responderId: 'resp-1',
        displayName: undefined,
      });

      const citizenUser = await verifier.verifyToken('dev-token:user-c1:citizen:div-similipal');
      expect(citizenUser).toEqual({
        userId: 'user-c1',
        role: 'citizen',
        divisionId: 'div-similipal',
        responderId: undefined,
        displayName: undefined,
      });
    });

    it('rejects empty, malformed, or incomplete dev tokens', async () => {
      const verifier = new MockDevAuthVerifier('test');

      await expect(verifier.verifyToken('')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
      await expect(verifier.verifyToken('dev:!!!not-json!!!')).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });
      await expect(verifier.verifyToken('dev-token:only-user')).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });
      await expect(verifier.verifyToken('Bearer xyz')).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      });
    });
  });

  describe('createAuthVerifier factory', () => {
    it('creates the matching verifier for mock, hmac, and http modes', () => {
      const mockEnv = loadEnv({ NODE_ENV: 'test', AUTH_PROVIDER_MODE: 'mock' });
      expect(createAuthVerifier(mockEnv)).toBeInstanceOf(MockDevAuthVerifier);

      const hmacEnv = loadEnv({
        NODE_ENV: 'production',
        AUTH_PROVIDER_MODE: 'hmac',
        AUTH_JWT_SECRET: VALID_SECRET,
      });
      expect(createAuthVerifier(hmacEnv)).toBeInstanceOf(HmacJwtAuthVerifier);

      const httpEnv = loadEnv({
        NODE_ENV: 'production',
        AUTH_PROVIDER_MODE: 'http',
        AUTH_VERIFY_URL: 'https://auth.example.com/verify',
      });
      expect(createAuthVerifier(httpEnv)).toBeInstanceOf(HttpBackendAuthVerifier);
    });
  });
});
