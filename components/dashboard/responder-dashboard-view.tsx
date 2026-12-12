import Link from "next/link";
import { ArrowRight, ClipboardList, Navigation, Radio } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";

export function ResponderDashboardView() {
  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Field Response Operations
          </p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Responder Overview
          </h1>
          <p className="mt-1 text-[14px] text-text-secondary">
            Manage shift availability, receive verified dispatches, and share
            authorised field GPS updates.
          </p>
        </div>
        <StatusBadge tone="neutral">Dashboard placeholder</StatusBadge>
      </header>

      <SurfaceCard elevation="raised" padding="md">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft border border-[#CADCCA] text-primary">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold text-foreground">
                GPS telemetry &amp; shift readiness
              </h2>
              <p className="mt-0.5 text-[13px] text-text-secondary">
                Authorised location sharing and assignment acknowledgement will
                be enabled in the field responder milestone.
              </p>
            </div>
          </div>

          <Link
            href="/responder/assignments"
            className="gs-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-medium shrink-0"
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            <span>Current Assignment</span>
          </Link>
        </div>
      </SurfaceCard>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SurfaceCard elevation="raised" padding="md" className="space-y-2.5">
          <span className="text-[13px] font-medium text-text-secondary">
            Active assignment
          </span>
          <div className="text-[26px] font-medium text-foreground">
            None queued
          </div>
          <p className="text-[12px] text-text-muted">
            Placeholder state · Dispatches from Forest Officers will appear here.
          </p>
        </SurfaceCard>

        <SurfaceCard elevation="raised" padding="md" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              Assignment history
            </span>
            <ClipboardList className="h-4 w-4 text-olive" aria-hidden="true" />
          </div>
          <div className="text-[26px] font-medium text-foreground gs-tabular">
            0 logs
          </div>
          <Link
            href="/responder/history"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover"
          >
            <span>Open assignment history</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </SurfaceCard>
      </div>
    </div>
  );
}
