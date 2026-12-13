"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

type GoogleAuthIntent = "login" | "signup";

const GOOGLE_AUTH_ERRORS: Record<string, string> = {
  not_configured: "Google sign-in is not configured yet.",
  cancelled: "Google sign-in was cancelled.",
  account_restricted:
    "Google sign-in is available for citizen accounts only. Use your account password to continue.",
  failed: "Google sign-in could not be completed. Please try again.",
};

export function GoogleAuthButton({ intent }: { intent: GoogleAuthIntent }) {
  return (
    <Suspense fallback={<GoogleAuthLink intent={intent} />}>
      <GoogleAuthButtonContent intent={intent} />
    </Suspense>
  );
}

function GoogleAuthButtonContent({ intent }: { intent: GoogleAuthIntent }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const errorCode = searchParams.get("google_error");
  const errorMessage = errorCode
    ? GOOGLE_AUTH_ERRORS[errorCode] ?? GOOGLE_AUTH_ERRORS.failed
    : null;

  useEffect(() => {
    if (!errorCode) return;

    const url = new URL(window.location.href);
    url.searchParams.delete("google_error");
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [errorCode, router]);

  return (
    <div className="space-y-3">
      {errorMessage && (
        <p
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/5 px-3.5 py-2.5 text-[13px] text-danger"
        >
          {errorMessage}
        </p>
      )}

      <div className="relative flex items-center">
        <div className="w-full border-t border-border-subtle" />
        <span className="absolute left-1/2 -translate-x-1/2 bg-background px-3 text-[12px] text-text-muted">
          or continue with
        </span>
      </div>

      <GoogleAuthLink intent={intent} />
    </div>
  );
}

function GoogleAuthLink({ intent }: { intent: GoogleAuthIntent }) {
  return (
    <a
      href={`/api/v1/auth/google?intent=${intent}`}
      className="gs-btn-secondary h-11 w-full rounded-xl px-4 text-[14px] font-medium inline-flex items-center justify-center gap-2.5"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 48 48"
        className="h-[18px] w-[18px]"
      >
        <path
          fill="#4285F4"
          d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"
        />
        <path
          fill="#34A853"
          d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.5H5.8v5.3A20 20 0 0 0 24 44Z"
        />
        <path
          fill="#FBBC05"
          d="M12.6 27.5a12 12 0 0 1 0-7.1v-5.3H5.8a20 20 0 0 0 0 17.7l6.8-5.3Z"
        />
        <path
          fill="#EA4335"
          d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.8 29.5 4 24 4A20 20 0 0 0 5.8 15.1l6.8 5.3c1.6-4.9 6.1-8.5 11.4-8.5Z"
        />
      </svg>
      <span>
        {intent === "signup" ? "Sign up with Google" : "Continue with Google"}
      </span>
    </a>
  );
}
