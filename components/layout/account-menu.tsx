"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  LogIn,
  LogOut,
  ShieldAlert,
  User,
  UserCheck,
} from "lucide-react";
import {
  ALL_USER_ROLES,
  getDashboardPathForRole,
  getRoleDefinition,
} from "@/config/roles";
import { useAuth } from "@/hooks/use-auth";
import type { UserRole } from "@/types";

interface AccountMenuProps {
  workspaceRole: UserRole;
}

export function AccountMenu({ workspaceRole }: AccountMenuProps) {
  const router = useRouter();
  const {
    session,
    status,
    isDemoModeEnabled,
    loginDemoRole,
    logout,
  } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const roleDef = getRoleDefinition(session?.user.role ?? workspaceRole);

  const handleSignOut = async () => {
    await logout();
    setOpen(false);
    router.push("/login");
  };

  const handleSwitchDemoRole = async (nextRole: UserRole) => {
    const result = await loginDemoRole(nextRole);
    setOpen(false);
    if (result.ok) {
      router.push(getDashboardPathForRole(nextRole));
    }
  };

  const triggerInitials =
    session?.user.initials ??
    (status === "loading" ? "…" : roleDef.shortLabel.slice(0, 2).toUpperCase());

  const triggerLabel =
    status === "loading"
      ? "Checking session"
      : session
        ? session.user.fullName
        : status === "expired"
          ? "Session expired"
          : "Not signed in";

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Account and session menu"
        className="gs-floating flex h-9 items-center gap-2 rounded-xl px-2.5 text-[13px] text-foreground"
      >
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-semibold ${
            session
              ? "bg-primary-soft text-primary"
              : "bg-surface-secondary text-text-secondary"
          }`}
        >
          {triggerInitials}
        </span>
        <span className="hidden md:inline max-w-[140px] truncate font-medium">
          {triggerLabel}
        </span>
        <ChevronDown
          className="h-3.5 w-3.5 text-text-muted shrink-0"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="region"
          aria-label="Account details and session controls"
          className="gs-floating absolute right-0 mt-2 w-72 rounded-2xl p-3.5 z-50"
        >
          {/* Session Status Header */}
          {session ? (
            <div className="border-b border-border-subtle pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <UserCheck
                    className="h-4 w-4 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[13px] font-semibold text-foreground truncate">
                    {session.user.fullName}
                  </span>
                </div>
                {session.isDemo && (
                  <span className="shrink-0 rounded-md bg-[#F8F0DF] border border-[#EAD7B1] px-1.5 py-0.5 text-[10px] font-medium text-[#946016]">
                    Demo Mode
                  </span>
                )}
              </div>
              <p className="mt-1 text-[12px] text-text-secondary">
                {roleDef.label}
                {session.user.areaLabel ? ` · ${session.user.areaLabel}` : ""}
              </p>
              <p className="mt-0.5 text-[11px] text-text-muted truncate">
                {session.user.email}
              </p>
            </div>
          ) : (
            <div className="border-b border-border-subtle pb-3">
              <div className="flex items-center gap-2 text-foreground">
                {status === "expired" ? (
                  <AlertCircle
                    className="h-4 w-4 text-warning shrink-0"
                    aria-hidden="true"
                  />
                ) : status === "access_denied" ? (
                  <ShieldAlert
                    className="h-4 w-4 text-danger shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <User
                    className="h-4 w-4 text-text-secondary shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="text-[13px] font-semibold">
                  {status === "loading"
                    ? "Verifying session..."
                    : status === "expired"
                      ? "Session expired"
                      : status === "access_denied"
                        ? "Access denied"
                        : "Unauthenticated preview"}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-text-secondary leading-relaxed">
                {status === "expired"
                  ? "Sign in again to resume your workspace session."
                  : "No active session. Sign in once authentication is connected."}
              </p>
            </div>
          )}

          {/* Account Actions */}
          <div className="mt-2.5 space-y-1">
            {session ? (
              <Link
                href="/profile"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[12px] font-medium text-foreground hover:bg-surface-secondary transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <User className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Profile &amp; preferences
                </span>
              </Link>
            ) : (
              <div
                className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] text-text-muted"
                title="Sign in to access your profile"
              >
                <span className="inline-flex items-center gap-2">
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  Profile
                </span>
                <span className="text-[11px]">Sign in required</span>
              </div>
            )}

            {session ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium text-danger hover:bg-[#F9EAEA] transition-colors"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {session.isDemo ? "Sign out (Demo session)" : "Sign out"}
                </span>
              </button>
            ) : (
              <Link
                href="/login"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-primary hover:bg-primary-soft/70 transition-colors"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Go to sign in</span>
              </Link>
            )}
          </div>

          {/* Development-Only Demo Role Previewer */}
          {isDemoModeEnabled && (
            <div className="mt-3 border-t border-border-subtle pt-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium text-text-muted">
                  Dev demo role preview
                </span>
                <span className="text-[10px] font-medium text-[#946016]">
                  Dev only
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_USER_ROLES.map((roleId) => {
                  const def = getRoleDefinition(roleId);
                  const active = (session?.user.role ?? workspaceRole) === roleId;
                  return (
                    <button
                      key={roleId}
                      type="button"
                      onClick={() => handleSwitchDemoRole(roleId)}
                      className={`rounded-lg px-2.5 py-1.5 text-left text-[12px] font-medium border transition-colors ${
                        active
                          ? "bg-primary-soft text-primary border-[#CADCCA]"
                          : "bg-surface-secondary/60 text-text-secondary border-transparent hover:bg-surface-secondary hover:text-foreground"
                      }`}
                    >
                      {def.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
