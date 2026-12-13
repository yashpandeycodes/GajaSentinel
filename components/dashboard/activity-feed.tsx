import { SectionHeader } from "@/components/shared/section-header";
import { SurfaceCard } from "@/components/shared/surface-card";
import type { SemanticTone } from "@/config/tokens";
import type { ActivityEvent } from "@/types";

interface ActivityFeedProps {
  events: readonly ActivityEvent[];
}

const DOT_TONE_CLASSES: Record<SemanticTone, string> = {
  critical: "bg-danger ring-4 ring-[#F9EAEA] dark:ring-danger/20",
  warning: "bg-warning ring-4 ring-[#F8F0DF] dark:ring-warning/20",
  info: "bg-info ring-4 ring-[#E9EFF6] dark:ring-info/20",
  success: "bg-success ring-4 ring-[#E6F2EB] dark:ring-success/20",
  olive: "bg-[#68785B] ring-4 ring-[#EFF2EC] dark:ring-olive/20",
  neutral: "bg-sage ring-4 ring-surface-secondary dark:ring-border",
};

export function ActivityFeed({ events }: ActivityFeedProps) {
  return (
    <SurfaceCard elevation="raised" padding="md" className="flex flex-col h-full">
      <SectionHeader
        title="Operational Activity"
        subtitle="Verification, analysis, and field coordination log"
      />

      <ol className="mt-5 flex-1 divide-y divide-border-subtle">
        {events.map((event) => (
          <li
            key={event.id}
            className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
          >
            <div className="pt-1.5 shrink-0">
              <span
                className={`block h-2 w-2 rounded-full ${DOT_TONE_CLASSES[event.tone]}`}
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[13px] font-medium text-foreground leading-snug">
                  {event.title}
                </p>
                <time className="font-mono text-[11px] text-text-muted gs-tabular shrink-0">
                  {event.timestampLabel}
                </time>
              </div>
              <p className="mt-0.5 text-[12px] text-text-secondary leading-relaxed">
                {event.detail}
              </p>
              {event.referenceId && (
                <span className="mt-1 inline-block font-mono text-[11px] font-medium text-olive">
                  {event.referenceId}
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </SurfaceCard>
  );
}
