import { SectionHeader } from "@/components/shared/section-header";
import { SurfaceCard } from "@/components/shared/surface-card";
import { formatShortTimestamp } from "@/lib/operations/lifecycle";
import type { IncidentEvent, IncidentEventActorType } from "@/types";

interface OperationalTimelineProps {
  events: readonly IncidentEvent[];
  title?: string;
  subtitle?: string;
  maxItems?: number;
}

const ACTOR_STYLE: Record<
  IncidentEventActorType,
  { dotClass: string; badgeText: string }
> = {
  CITIZEN: { dotClass: "bg-warning ring-4 ring-[#F8F0DF]", badgeText: "Citizen" },
  OFFICER: { dotClass: "bg-primary ring-4 ring-primary-soft", badgeText: "Officer" },
  RESPONDER: { dotClass: "bg-success ring-4 ring-[#E6F2EB]", badgeText: "Responder" },
  AI_ASSISTANT: { dotClass: "bg-info ring-4 ring-[#E9EFF6]", badgeText: "AI Assistant" },
  SYSTEM: { dotClass: "bg-sage ring-4 ring-surface-secondary", badgeText: "System" },
};

export function OperationalTimeline({
  events,
  title = "Operational Activity Timeline",
  subtitle = "Recorded verification, coordination, and response events",
  maxItems,
}: OperationalTimelineProps) {
  const visibleEvents = maxItems ? events.slice(0, maxItems) : events;

  return (
    <SurfaceCard elevation="raised" padding="md">
      <SectionHeader title={title} subtitle={subtitle} />

      {visibleEvents.length === 0 ? (
        <p className="mt-4 rounded-xl border border-border bg-surface-secondary/50 px-3.5 py-3 text-[13px] text-text-secondary">
          No timeline events recorded for this incident yet.
        </p>
      ) : (
        <ol className="mt-4 divide-y divide-border-subtle">
          {visibleEvents.map((event) => {
            const actorStyle = ACTOR_STYLE[event.actorType];
            return (
              <li
                key={event.id}
                className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="pt-1.5 shrink-0">
                  <span
                    className={`block h-2 w-2 rounded-full ${actorStyle.dotClass}`}
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-[13px] font-medium text-foreground leading-snug">
                      {event.title}
                    </p>
                    <time
                      dateTime={event.timestampIso}
                      className="font-mono text-[11px] text-text-muted gs-tabular shrink-0"
                    >
                      {formatShortTimestamp(event.timestampIso)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-[12px] text-text-secondary leading-relaxed">
                    {event.description}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
                    <span className="font-medium text-olive">
                      {actorStyle.badgeText} · {event.actorLabel}
                    </span>
                    {event.referenceId && (
                      <>
                        <span>·</span>
                        <span className="font-mono">{event.referenceId}</span>
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </SurfaceCard>
  );
}
