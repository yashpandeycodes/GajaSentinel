"use client";

import { useSearchParams } from "next/navigation";

export function AuthRequiredNotice() {
  const searchParams = useSearchParams();
  if (searchParams.get("reason") !== "auth_required") {
    return null;
  }

  return (
    <div
      role="status"
      className="gs-surface-soft rounded-xl px-3.5 py-2.5 text-[13px] text-text-secondary"
    >
      Sign in to access your authorised GajaSentinel workspace.
    </div>
  );
}
