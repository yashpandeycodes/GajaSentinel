"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, Eye, EyeOff, Info, Loader2 } from "lucide-react";
import { SUPPORTED_LOCALES, type SupportedLocale } from "@/config/locales";
import { useAuth } from "@/hooks/use-auth";
import { useLocale } from "@/hooks/use-locale";
import { validateCitizenRegistration } from "@/lib/auth/validation";
import { getAuthMessages } from "@/lib/i18n/auth-messages";
import { SessionStatusBanner } from "./session-status-banner";

export function RegisterForm() {
  const router = useRouter();
  const { error, isDemoModeEnabled, registerCitizen, clearError } = useAuth();
  const { locale, setLocale } = useLocale();
  const messages = getAuthMessages(locale);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [district, setDistrict] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const clearFieldError = (field: string) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    clearError();
    setSuccessMessage(null);

    const payload = {
      fullName,
      email,
      phone: phone.trim() || undefined,
      district: district.trim() || undefined,
      password,
      confirmPassword,
    };

    const validation = validateCitizenRegistration(payload);
    setFieldErrors(validation.fieldErrors);
    if (!validation.valid) {
      return;
    }

    setSubmitting(true);
    const result = await registerCitizen(payload);
    setSubmitting(false);

    if (result.ok) {
      setSuccessMessage(result.data.message);
      if (isDemoModeEnabled) {
        router.push("/citizen/dashboard");
      } else {
        setPassword("");
        setConfirmPassword("");
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            {messages.register.heading}
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary">
            {messages.register.subtitle}
          </p>
        </div>

        {/* Localisation Readiness Selector (English / Odia prepared) */}
        <label className="sr-only" htmlFor="register-locale">
          Interface language
        </label>
        <select
          id="register-locale"
          value={locale}
          onChange={(event) => setLocale(event.target.value as SupportedLocale)}
          className="gs-surface-soft rounded-lg px-2.5 py-1.5 text-[12px] text-text-secondary shrink-0"
          title="Citizen localisation readiness"
        >
          {SUPPORTED_LOCALES.map((option) => (
            <option key={option.code} value={option.code}>
              {option.nativeLabel}
            </option>
          ))}
        </select>
      </div>

      {/* Citizen-only onboarding notice */}
      <div className="gs-surface-soft rounded-xl p-3 flex items-start gap-2.5 text-[12px] text-text-secondary leading-relaxed">
        <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
        <span>{messages.register.citizenNotice}</span>
      </div>

      {error && <SessionStatusBanner error={error} />}

      {successMessage && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-[#C5DFCF] bg-[#E6F2EB] p-3.5 text-[13px] text-[#226644]"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
          {!isDemoModeEnabled && (
            <Link
              href="/login"
              className="shrink-0 font-semibold underline underline-offset-4 hover:text-[#16472E]"
            >
              Sign in
            </Link>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
        {/* Full Name */}
        <div>
          <label
            htmlFor="reg-full-name"
            className="block text-[13px] font-medium text-foreground mb-1"
          >
            {messages.register.fullNameLabel}
          </label>
          <input
            id="reg-full-name"
            name="fullName"
            type="text"
            autoComplete="name"
            required
            value={fullName}
            onChange={(event) => {
              setFullName(event.target.value);
              clearFieldError("fullName");
            }}
            placeholder={messages.register.fullNamePlaceholder}
            aria-invalid={Boolean(fieldErrors.fullName)}
            aria-describedby={
              fieldErrors.fullName ? "reg-full-name-error" : undefined
            }
            className={`gs-surface-recessed h-10 w-full rounded-xl px-3.5 text-[14px] text-foreground placeholder:text-text-muted ${
              fieldErrors.fullName ? "border-danger" : "focus:border-primary/50"
            }`}
          />
          {fieldErrors.fullName && (
            <p
              id="reg-full-name-error"
              className="mt-1 text-[12px] text-danger font-medium"
            >
              {fieldErrors.fullName}
            </p>
          )}
        </div>

        {/* Email Address */}
        <div>
          <label
            htmlFor="reg-email"
            className="block text-[13px] font-medium text-foreground mb-1"
          >
            {messages.register.emailLabel}
          </label>
          <input
            id="reg-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              clearFieldError("email");
            }}
            placeholder={messages.register.emailPlaceholder}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "reg-email-error" : undefined}
            className={`gs-surface-recessed h-10 w-full rounded-xl px-3.5 text-[14px] text-foreground placeholder:text-text-muted ${
              fieldErrors.email ? "border-danger" : "focus:border-primary/50"
            }`}
          />
          {fieldErrors.email && (
            <p
              id="reg-email-error"
              className="mt-1 text-[12px] text-danger font-medium"
            >
              {fieldErrors.email}
            </p>
          )}
        </div>

        {/* Provisional Phone & District Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="reg-phone"
              className="block text-[12px] font-medium text-text-secondary mb-1"
            >
              {messages.register.phoneLabel}
            </label>
            <input
              id="reg-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
                clearFieldError("phone");
              }}
              placeholder={messages.register.phonePlaceholder}
              aria-invalid={Boolean(fieldErrors.phone)}
              aria-describedby={
                fieldErrors.phone ? "reg-phone-error" : undefined
              }
              className={`gs-surface-recessed h-10 w-full rounded-xl px-3 text-[13px] text-foreground placeholder:text-text-muted ${
                fieldErrors.phone ? "border-danger" : "focus:border-primary/50"
              }`}
            />
            {fieldErrors.phone && (
              <p
                id="reg-phone-error"
                className="mt-1 text-[12px] text-danger font-medium"
              >
                {fieldErrors.phone}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="reg-district"
              className="block text-[12px] font-medium text-text-secondary mb-1"
            >
              {messages.register.districtLabel}
            </label>
            <input
              id="reg-district"
              name="district"
              type="text"
              autoComplete="address-level2"
              value={district}
              onChange={(event) => {
                setDistrict(event.target.value);
                clearFieldError("district");
              }}
              placeholder={messages.register.districtPlaceholder}
              aria-invalid={Boolean(fieldErrors.district)}
              aria-describedby={
                fieldErrors.district ? "reg-district-error" : undefined
              }
              className={`gs-surface-recessed h-10 w-full rounded-xl px-3 text-[13px] text-foreground placeholder:text-text-muted ${
                fieldErrors.district
                  ? "border-danger"
                  : "focus:border-primary/50"
              }`}
            />
            {fieldErrors.district && (
              <p
                id="reg-district-error"
                className="mt-1 text-[12px] text-danger font-medium"
              >
                {fieldErrors.district}
              </p>
            )}
          </div>
        </div>

        {/* Password */}
        <div>
          <label
            htmlFor="reg-password"
            className="block text-[13px] font-medium text-foreground mb-1"
          >
            {messages.register.passwordLabel}
          </label>
          <div className="relative">
            <input
              id="reg-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearFieldError("password");
              }}
              placeholder={messages.register.passwordPlaceholder}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password ? "reg-password-error" : undefined
              }
              className={`gs-surface-recessed h-10 w-full rounded-xl pl-3.5 pr-10 text-[14px] text-foreground placeholder:text-text-muted ${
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
              className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-text-muted hover:text-foreground transition-colors"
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
              id="reg-password-error"
              className="mt-1 text-[12px] text-danger font-medium"
            >
              {fieldErrors.password}
            </p>
          )}
        </div>

        {/* Confirm Password */}
        <div>
          <label
            htmlFor="reg-confirm-password"
            className="block text-[13px] font-medium text-foreground mb-1"
          >
            {messages.register.confirmPasswordLabel}
          </label>
          <div className="relative">
            <input
              id="reg-confirm-password"
              name="confirmPassword"
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                clearFieldError("confirmPassword");
              }}
              placeholder={messages.register.confirmPasswordPlaceholder}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={
                fieldErrors.confirmPassword
                  ? "reg-confirm-password-error"
                  : undefined
              }
              className={`gs-surface-recessed h-10 w-full rounded-xl pl-3.5 pr-10 text-[14px] text-foreground placeholder:text-text-muted ${
                fieldErrors.confirmPassword
                  ? "border-danger"
                  : "focus:border-primary/50"
              }`}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={
                showConfirmPassword
                  ? "Hide confirm password"
                  : "Show confirm password"
              }
              aria-pressed={showConfirmPassword}
              className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-text-muted hover:text-foreground transition-colors"
            >
              {showConfirmPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {fieldErrors.confirmPassword && (
            <p
              id="reg-confirm-password-error"
              className="mt-1 text-[12px] text-danger font-medium"
            >
              {fieldErrors.confirmPassword}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="gs-btn-primary h-11 w-full rounded-xl px-4 text-[14px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-70 mt-1"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{messages.register.submittingLabel}</span>
            </>
          ) : (
            <>
              <span>{messages.register.submitLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <div className="border-t border-border-subtle pt-4 text-[13px] text-text-secondary">
        <span>{messages.register.loginPrompt} </span>
        <Link
          href="/login"
          className="font-medium text-primary hover:text-primary-hover underline underline-offset-4"
        >
          {messages.register.loginLinkLabel}
        </Link>
      </div>
    </div>
  );
}
