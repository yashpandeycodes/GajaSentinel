"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowRight, Loader2, Lock } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { FieldShell } from "@/components/layout/field-shell";
import { SurfaceCard } from "@/components/shared/surface-card";
import { getDashboardPathForRole, getRoleDefinition } from "@/config/roles";
import { SITE_CONFIG } from "@/config/site";
import { useAuth } from "@/hooks/use-auth";
import type { BreadcrumbItem } from "@/types";
import { SharedProfileView } from "./shared-profile-view";

export function ProfileShellRouter() {
  const router = useRouter();
  const { session, status } = useAuth();

  useEffect(() => {
    if (status === "loading") return;
    if (status !== "authenticated" || !session) {
      router.replace("/login?reason=auth_required");
    }
  }, [status, session, router]);

  if (status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="gs-surface-soft inline-flex items-center gap-2.5 rounded-xl px-4 py-3 text-[13px] text-text-secondary">
          <Loader2
            className="h-4 w-4 animate-spin text-primary"
            aria-hidden="true"
          />
          <span>Verifying account session...</span>
        </div>
      </div>
    );
  }

  if (status !== "authenticated" || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <SurfaceCard elevation="raised" padding="lg" className="max-w-md w-full">
          <div className="flex items-center gap-2.5 text-foreground">
            <Lock className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            <h1 className="text-[16px] font-semibold">
              Authentication required
            </h1>
          </div>
          <p className="mt-2 text-[13px] text-text-secondary leading-relaxed">
            Sign in to view your GajaSentinel profile and device preferences.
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

  const role = session.user.role;
  if (role === "OFFICER" || role === "ADMIN") {
    const roleDef = getRoleDefinition(role);
    const breadcrumbs: BreadcrumbItem[] = [
      { label: SITE_CONFIG.name, href: getDashboardPathForRole(role) },
      { label: roleDef.workspaceLabel },
      { label: "Profile" },
    ];
    return (
      <DashboardShell role={role} breadcrumbs={breadcrumbs}>
        <SharedProfileView />
      </DashboardShell>
    );
  }

  return (
    <FieldShell role={role}>
      <SharedProfileView />
    </FieldShell>
  );
}
