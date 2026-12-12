import Link from "next/link";
import { ArrowLeft, Layers } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";

interface PlaceholderWorkspaceViewProps {
  roleLabel: string;
  title: string;
  description: string;
  routePath: string;
  backHref: string;
  backLabel: string;
  plannedCapabilities: readonly string[];
}

export function PlaceholderWorkspaceView({
  roleLabel,
  title,
  description,
  routePath,
  backHref,
  backLabel,
  plannedCapabilities,
}: PlaceholderWorkspaceViewProps) {
  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">{roleLabel}</p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em] leading-tight text-foreground">
            {title}
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            {description}
          </p>
        </div>
        <StatusBadge tone="neutral">Route placeholder</StatusBadge>
      </header>

      <SurfaceCard elevation="raised" padding="lg" className="max-w-3xl">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft border border-[#CADCCA] text-primary">
            <Layers className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold text-foreground">
                Module scaffold ready
              </h2>
              <span className="font-mono text-[11px] text-text-muted">
                {routePath}
              </span>
            </div>
            <p className="mt-1.5 text-[13px] text-text-secondary leading-relaxed">
              This route is established in Milestone 02 for role-based
              navigation and architecture. Feature implementation and backend
              data integration are scheduled for upcoming milestones.
            </p>

            <ul className="mt-4 space-y-2 border-t border-border-subtle pt-4 text-[13px] text-text-secondary">
              {plannedCapabilities.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-sage shrink-0"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-5">
              <Link
                href={backHref}
                className="gs-btn-secondary inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>{backLabel}</span>
              </Link>
            </div>
          </div>
        </div>
      </SurfaceCard>
    </div>
  );
}
