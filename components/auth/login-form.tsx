"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import {
  ALL_USER_ROLES,
  getDashboardPathForRole,
  getRoleDefinition,
} from "@/config/roles";
import { useAuth } from "@/hooks/use-auth";
import { validateLoginCredentials } from "@/lib/auth/validation";
import { getAuthMessages } from "@/lib/i18n/auth-messages";
import type { UserRole } from "@/types";
import { AuthRequiredNotice } from "./auth-required-notice";
import { SessionStatusBanner } from "./session-status-banner";

export function LoginForm() {
  const router = useRouter();
  const {
    session,
    status,
    error,
    isDemoModeEnabled,
    login,
    loginQuickRole,
    loginDemoRole,
    clearError,
  } = useAuth();

  const messages = getAuthMessages("en");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (status === "authenticated" && session) {
      router.replace(getDashboardPathForRole(session.user.role));
    }
  }, [status, session, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearError();

    const validation = validateLoginCredentials({ email, password });
    setFieldErrors(validation.fieldErrors);
    if (!validation.valid) {
      return;
    }

    setSubmitting(true);
    const result = await login({ email: email.trim(), password });
    setSubmitting(false);

    if (result.ok) {
      router.push(getDashboardPathForRole(result.data.user.role));
    }
  };

  const handleDemoLogin = async (role: UserRole) => {
    clearError();
    setSubmitting(true);
    const result = await loginDemoRole(role);
    setSubmitting(false);
    if (result.ok) {
      router.push(getDashboardPathForRole(role));
    }
  };

  const handleQuickJudgeLogin = async (role: Exclude<UserRole, "ADMIN">) => {
    clearError();
    setSubmitting(true);
    const result = await loginQuickRole(role);
    setSubmitting(false);
    if (result.ok) {
      router.push(getDashboardPathForRole(role));
    }
  };

  const quickDemoRoles = ALL_USER_ROLES.filter(
    (roleId): roleId is Exclude<UserRole, "ADMIN"> => roleId !== "ADMIN",
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
          {messages.login.heading}
        </h1>
        <p className="mt-1.5 text-[14px] text-text-secondary">
          {messages.login.subtitle}
        </p>
      </div>

      {status === "loading" && (
        <div className="gs-surface-soft rounded-xl px-3.5 py-2.5 text-[13px] text-text-secondary flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          <span>Checking existing session...</span>
        </div>
      )}

      {!error && status === "unauthenticated" && (
        <Suspense fallback={null}>
          <AuthRequiredNotice />
        </Suspense>
      )}

      {error && <SessionStatusBanner error={error} />}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Email Input */}
        <div>
          <label
            htmlFor="login-email"
            className="block text-[13px] font-medium text-foreground mb-1.5"
          >
            {messages.login.emailLabel}
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: "" }));
              }
            }}
            placeholder={messages.login.emailPlaceholder}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
            className={`gs-surface-recessed h-11 w-full rounded-xl px-3.5 text-[14px] text-foreground placeholder:text-text-muted transition-colors ${
              fieldErrors.email ? "border-danger" : "focus:border-primary/50"
            }`}
          />
          {fieldErrors.email && (
            <p
              id="login-email-error"
              className="mt-1.5 text-[12px] text-danger font-medium"
            >
              {fieldErrors.email}
            </p>
          )}
        </div>

        {/* Password Input */}
        <div>
          <label
            htmlFor="login-password"
            className="block text-[13px] font-medium text-foreground mb-1.5"
          >
            {messages.login.passwordLabel}
          </label>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: "" }));
                }
              }}
              placeholder={messages.login.passwordPlaceholder}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password ? "login-password-error" : undefined
              }
              className={`gs-surface-recessed h-11 w-full rounded-xl pl-3.5 pr-11 text-[14px] text-foreground placeholder:text-text-muted transition-colors ${
                fieldErrors.password
                  ? "border-danger"
                  : "focus:border-primary/50"
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:text-foreground hover:bg-surface/60 transition-colors"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {fieldErrors.password && (
            <p
              id="login-password-error"
              className="mt-1.5 text-[12px] text-danger font-medium"
            >
              {fieldErrors.password}
            </p>
          )}
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={submitting}
          className="gs-btn-primary h-11 w-full rounded-xl px-4 text-[14px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-70"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{messages.login.submittingLabel}</span>
            </>
          ) : (
            <>
              <span>{messages.login.submitLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      {/* Link to Citizen Registration */}
      <div className="border-t border-border-subtle pt-4 text-[13px] text-text-secondary">
        <span>{messages.login.registerPrompt} </span>
        <Link
          href="/register"
          className="font-medium text-primary hover:text-primary-hover underline underline-offset-4"
        >
          {messages.login.registerLinkLabel}
        </Link>
      </div>

      {/* Quick Judge / Demo Access (Non-Admin live accounts) */}
      <section
        aria-label="Quick Demo Access"
        className="gs-surface-soft rounded-2xl p-4 space-y-2.5 border border-border-subtle"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[12px] font-semibold text-foreground">
            Quick Demo Login
          </h2>
          <span className="text-[11px] text-text-muted">
            Live DB &amp; Realtime
          </span>
        </div>
        <p className="text-[12px] text-text-secondary leading-relaxed">
          One-click sign-in for Citizen, Forest Officer, and Field Responder
          accounts. Admin access requires email and password above.
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {quickDemoRoles.map((roleId) => {
            const def = getRoleDefinition(roleId);
            return (
              <button
                key={roleId}
                type="button"
                disabled={submitting}
                onClick={() => void handleQuickJudgeLogin(roleId)}
                className="gs-btn-secondary rounded-xl px-3 py-2 text-center text-[12px] font-medium disabled:opacity-60"
              >
                {def.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Development-Only Developer Preview Section (Inert and absent in production) */}
      {isDemoModeEnabled && (
        <section
          aria-label="Developer Preview"
          className="gs-surface-soft rounded-2xl p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[12px] font-semibold text-foreground">
              Developer Preview
            </h2>
            <span className="text-[11px] text-text-muted">
              Demo Mode · Dev only
            </span>
          </div>
          <p className="text-[12px] text-text-secondary leading-relaxed">
            Quick-login with fictional test accounts. Disabled in production.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {ALL_USER_ROLES.map((roleId) => {
              const def = getRoleDefinition(roleId);
              return (
                <button
                  key={roleId}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoLogin(roleId)}
                  className="gs-btn-secondary rounded-xl px-3 py-1.5 text-left text-[12px] font-medium"
                >
                  {def.label}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
