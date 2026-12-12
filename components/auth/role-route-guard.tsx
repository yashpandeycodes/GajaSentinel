"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ArrowRight, Loader2, Lock, ShieldAlert } from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";
import { getDashboardPathForRole, getRoleDefinition } from "@/config/roles";
import { useAuth } from "@/hooks/use-auth";
import type { UserRole } from "@/types";

interface RoleRouteGuardProps {
  workspaceRole: UserRole;
  children: ReactNode;
}

/**
 * Client-side UX route guard for role workspaces.
 * Redirects unauthenticated visitors to /login and cross-role visitors
 * to their authorised dashboard. Real authorization must be enforced by the backend.
 */
export function RoleRouteGuard({
  workspaceRole,
  children,
}: RoleRouteGuardProps) {
  const router = useRouter();
  const { session, status } = useAuth();

  const targetRoleDef = getRoleDefinition(workspaceRole);

  useEffect(() => {
    if (status === "loading") return;

    if (status !== "authenticated" || !session) {
      router.replace("/login?reason=auth_required");
      return;
    }

    if (session.user.role !== workspaceRole) {
      router.replace(getDashboardPathForRole(session.user.role));
    }
  }, [status, session, workspaceRole, router]);

  if (status === "loading") {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="gs-surface-soft inline-flex items-center gap-2.5 rounded-xl px-4 py-3 text-[13px] text-text-secondary">
          <Loader2
            className="h-4 w-4 animate-spin text-primary"
            aria-hidden="true"
          />
          <span>Verifying workspace session...</span>
        </div>
      </div>
    );
  }

  if (status !== "authenticated" || !session) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-4">
        <SurfaceCard elevation="raised" padding="lg" className="max-w-md w-full">
          <div className="flex items-center gap-2.5 text-foreground">
            <Lock className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold">
              Authentication required
            </h2>
          </div>
          <p className="mt-2 text-[13px] text-text-secondary leading-relaxed">
            Sign in to access the {targetRoleDef.label} workspace. Redirecting
            to sign in...
          </p>
          <div className="mt-4">
            <Link
              href="/login"
              className="gs-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium"
            >
              <span>Go to sign in</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </SurfaceCard>
      </div>
    );
  }

  if (session.user.role !== workspaceRole) {
    const userRoleDef = getRoleDefinition(session.user.role);
    const userDashboardHref = getDashboardPathForRole(session.user.role);

    return (
      <div className="flex min-h-[50vh] items-center justify-center p-4">
        <SurfaceCard elevation="raised" padding="lg" className="max-w-md w-full">
          <div className="flex items-center gap-2.5 text-danger">
            <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold text-foreground">
              Workspace access restricted
            </h2>
          </div>
          <p className="mt-2 text-[13px] text-text-secondary leading-relaxed">
            This route belongs to the{" "}
            <strong className="font-medium text-foreground">
              {targetRoleDef.label}
            </strong>{" "}
            workspace. You are currently signed in as{" "}
            <strong className="font-medium text-foreground">
              {userRoleDef.label}
            </strong>
            . Redirecting to your authorised dashboard...
          </p>
          <div className="mt-4">
            <Link
              href={userDashboardHref}
              className="gs-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium"
            >
              <span>Go to {userRoleDef.label} Dashboard</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </SurfaceCard>
      </div>
    );
  }

  return <>{children}</>;
}
