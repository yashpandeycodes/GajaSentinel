import Link from "next/link";
import { ArrowRight, Settings, Trees, Users } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";

export function AdminDashboardView() {
  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Platform Governance · Central Command
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Administration Overview
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Provision authorised officer and responder accounts, configure
            operational divisions, and manage platform policies.
          </p>
        </div>
        <StatusBadge tone="neutral">Dashboard placeholder</StatusBadge>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              Personnel &amp; Roles
            </span>
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            Officer, responder, and administrator onboarding follows authorised
            approval workflows rather than public self-registration.
          </p>
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover"
          >
            <span>Open user management</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </SurfaceCard>

        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              Operational Areas
            </span>
            <Trees className="h-4 w-4 text-olive" aria-hidden="true" />
          </div>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            Division boundaries, buffer zones, and corridor definitions will be
            managed here once GIS boundaries are integrated.
          </p>
          <span className="inline-block text-[12px] text-text-muted">
            Scheduled in upcoming milestone
          </span>
        </SurfaceCard>

        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              System Settings
            </span>
            <Settings className="h-4 w-4 text-text-secondary" aria-hidden="true" />
          </div>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            Alert thresholds, division defaults, and platform configuration
            policies.
          </p>
          <Link
            href="/admin/settings"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover"
          >
            <span>Open system settings</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </SurfaceCard>
      </div>
    </div>
  );
}
