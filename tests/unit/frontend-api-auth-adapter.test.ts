import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiAuthAdapter } from '../../lib/auth/api-auth-adapter';

describe('ApiAuthAdapter (Member 1 <-> Member 2 Auth Integration)', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('logs in via POST /api/v1/auth/login with credentials: include and maps user session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          message: 'Login successful',
          user: {
            id: 'usr-1',
            name: 'Forest Officer',
            email: 'officer@gajasentinel.test',
            role: 'OFFICER',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const adapter = new ApiAuthAdapter();
    const res = await adapter.login({
      email: ' Officer@GajaSentinel.test ',
      password: 'GajaDemo@2026!',
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.isDemo).toBe(false);
      expect(res.data.user).toEqual({
        id: 'usr-1',
        fullName: 'Forest Officer',
        email: 'officer@gajasentinel.test',
        role: 'OFFICER',
        areaLabel: undefined,
        initials: 'FO',
        isDemoAccount: false,
      });
    }

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/login',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({
          email: 'officer@gajasentinel.test',
          password: 'GajaDemo@2026!',
        }),
      }),
    );
  });

  it('enriches RESPONDER areaLabel from GET /api/v1/responders/me after login', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            user: {
              id: 'usr-resp',
              name: 'Field Responder',
              email: 'responder@gajasentinel.test',
              role: 'RESPONDER',
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            responder: {
              designation: 'Field Responder',
              division: 'Odisha Forest Division',
            },
          }),
          { status: 200 },
        ),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const adapter = new ApiAuthAdapter();
    const res = await adapter.login({
      email: 'responder@gajasentinel.test',
      password: 'GajaDemo@2026!',
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.user.role).toBe('RESPONDER');
      expect(res.data.user.areaLabel).toBe('Field Responder · Odisha Forest Division');
    }
  });

  it('sends strict { name, email, password } payload to POST /api/v1/auth/register and maps 409 conflicts', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            message: 'Registration successful',
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            message: 'Email already registered',
          }),
          { status: 409 },
        ),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const adapter = new ApiAuthAdapter();
    const okRes = await adapter.registerCitizen({
      fullName: 'Asha Devi',
      email: 'Asha@example.com',
      phone: '+91 9876543210',
      district: 'Dhenkanal',
      password: 'StrongPassword123!',
      confirmPassword: 'StrongPassword123!',
    });

    expect(okRes).toEqual({
      ok: true,
      data: { message: 'Registration successful' },
    });

    // Must strip confirmPassword, phone, district to match Member 2's .strict() schema
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/register',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({
          name: 'Asha Devi',
          email: 'asha@example.com',
          password: 'StrongPassword123!',
        }),
      }),
    );

    const dupRes = await adapter.registerCitizen({
      fullName: 'Asha Devi',
      email: 'asha@example.com',
      password: 'StrongPassword123!',
      confirmPassword: 'StrongPassword123!',
    });
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) {
      expect(dupRes.error.code).toBe('VALIDATION_ERROR');
      expect(dupRes.error.fieldErrors?.email).toBe('Email already registered');
    }
  });

  it('returns null session on 401 from GET /api/v1/auth/me and clears session on logout', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, message: 'Unauthorized' }), { status: 401 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, message: 'Logout successful' }), { status: 200 }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const adapter = new ApiAuthAdapter();
    const sessionRes = await adapter.getCurrentSession();
    expect(sessionRes).toEqual({ ok: true, data: null });

    const logoutRes = await adapter.logout();
    expect(logoutRes).toEqual({ ok: true, data: undefined });
  });

  it('logs in quickly via POST /api/v1/auth/demo-login for non-admin roles', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          user: {
            id: 'usr-cit',
            name: 'Village Citizen',
            email: 'citizen@gajasentinel.test',
            role: 'CITIZEN',
          },
        }),
        { status: 200 },
      ),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const adapter = new ApiAuthAdapter();
    const res = await adapter.loginQuickRole('CITIZEN');
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/demo-login',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ role: 'CITIZEN' }),
      }),
    );
  });
});
