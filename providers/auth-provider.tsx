"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { IS_DEMO_AUTH_ENABLED } from "@/config/auth";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import {
  getAuthAdapter,
  getDemoAdapterIfEnabled,
  isSessionExpired,
} from "@/lib/auth/auth-service";
import type {
  AuthResult,
  AuthSession,
  AuthenticationError,
  AuthenticationStatus,
  LoginCredentials,
  RegistrationData,
  UserRole,
} from "@/types";

export interface AuthContextValue {
  session: AuthSession | null;
  status: AuthenticationStatus;
  error: AuthenticationError | null;
  isDemoModeEnabled: boolean;
  login: (credentials: LoginCredentials) => Promise<AuthResult<AuthSession>>;
  loginQuickRole: (
    role: Exclude<UserRole, "ADMIN">,
  ) => Promise<AuthResult<AuthSession>>;
  loginDemoRole: (role: UserRole) => Promise<AuthResult<AuthSession>>;
  registerCitizen: (
    payload: RegistrationData,
  ) => Promise<AuthResult<{ message: string }>>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [status, setStatus] = useState<AuthenticationStatus>("loading");
  const [error, setError] = useState<AuthenticationError | null>(null);

  useEffect(() => {
    let active = true;

    async function hydrateSession() {
      const adapter = getAuthAdapter();
      const result = await adapter.getCurrentSession();

      if (!active) return;

      if (!result.ok) {
        setSession(null);
        setStatus("error");
        setError(result.error);
        return;
      }

      if (!result.data) {
        setSession(null);
        setStatus("unauthenticated");
        return;
      }

      if (isSessionExpired(result.data)) {
        setSession(null);
        setStatus("expired");
        setError({
          code: "SESSION_EXPIRED",
          message: "Your session has expired. Please sign in again.",
        });
        return;
      }

      setSession(result.data);
      setStatus("authenticated");
    }

    void hydrateSession();
    return () => {
      active = false;
    };
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<AuthResult<AuthSession>> => {
      setError(null);
      const adapter = getAuthAdapter();
      const result = await adapter.login(credentials);

      if (!result.ok) {
        setError(result.error);
        if (result.error.code === "ACCESS_DENIED") {
          setStatus("access_denied");
        } else if (result.error.code === "SESSION_EXPIRED") {
          setStatus("expired");
        } else if (result.error.code === "NETWORK_ERROR") {
          setStatus("error");
        } else {
          setStatus("unauthenticated");
        }
        return result;
      }

      setSession(result.data);
      setStatus("authenticated");
      return result;
    },
    [],
  );

  const loginDemoRole = useCallback(
    async (role: UserRole): Promise<AuthResult<AuthSession>> => {
      setError(null);
      const demoAdapter = getDemoAdapterIfEnabled();

      if (!demoAdapter) {
        const disabledError: AuthenticationError = {
          code: "DEMO_DISABLED",
          message: "Demo authentication is disabled in this environment.",
        };
        setError(disabledError);
        return { ok: false, error: disabledError };
      }

      const result = await demoAdapter.loginAsDemoRole(role);
      if (!result.ok) {
        setError(result.error);
        return result;
      }

      setSession(result.data);
      setStatus("authenticated");
      return result;
    },
    [],
  );

  const loginQuickRole = useCallback(
    async (
      role: Exclude<UserRole, "ADMIN">,
    ): Promise<AuthResult<AuthSession>> => {
      setError(null);
      const adapter = getAuthAdapter();
      const result = adapter.loginQuickRole
        ? await adapter.loginQuickRole(role)
        : await loginDemoRole(role);

      if (!result.ok) {
        setError(result.error);
        setStatus(
          result.error.code === "NETWORK_ERROR" ? "error" : "unauthenticated",
        );
        return result;
      }

      setSession(result.data);
      setStatus("authenticated");
      return result;
    },
    [loginDemoRole],
  );

  const registerCitizen = useCallback(
    async (
      payload: RegistrationData,
    ): Promise<AuthResult<{ message: string }>> => {
      setError(null);
      const adapter = getAuthAdapter();
      const result = await adapter.registerCitizen(payload);

      if (!result.ok) {
        setError(result.error);
        return result;
      }

      // If demo mode created a local citizen demo session, hydrate it
      if (IS_DEMO_AUTH_ENABLED) {
        const sessionResult = await adapter.getCurrentSession();
        if (sessionResult.ok && sessionResult.data) {
          setSession(sessionResult.data);
          setStatus("authenticated");
        }
      }

      return result;
    },
    [],
  );

  const logout = useCallback(async () => {
    if (session && !session.isDemo && session.user.role === "RESPONDER") {
      await fetch(API_ENDPOINTS.responders.meStatus, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "OFF_DUTY" }),
      }).catch(() => {});
    }
    const adapter = getAuthAdapter();
    await adapter.logout();
    setSession(null);
    setError(null);
    setStatus("unauthenticated");
  }, [session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      status,
      error,
      isDemoModeEnabled: IS_DEMO_AUTH_ENABLED,
      login,
      loginQuickRole,
      loginDemoRole,
      registerCitizen,
      logout,
      clearError,
    }),
    [
      session,
      status,
      error,
      login,
      loginQuickRole,
      loginDemoRole,
      registerCitizen,
      logout,
      clearError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
