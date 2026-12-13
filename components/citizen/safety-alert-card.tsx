import { AlertTriangle, CheckCircle2, Info, MapPin } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { ALERT_SEVERITY_CONFIG } from "@/config/citizen-statuses";
import type { SafetyAlert } from "@/types";

interface SafetyAlertCardProps {
  alert: SafetyAlert;
  severityLabel: string;
  localityLabel: string;
  publishedLabel: string;
  guidanceHeading: string;
  sampleTagLabel?: string;
  actionLabel?: string;
  onViewDetails?: (alert: SafetyAlert) => void;
  expanded?: boolean;
  onConfirmReceived?: (alertId: string) => void | Promise<void>;
  confirming?: boolean;
}

export function SafetyAlertCard({
  alert,
  severityLabel,
  localityLabel,
  publishedLabel,
  guidanceHeading,
  sampleTagLabel = "Sample alert",
  actionLabel,
  onViewDetails,
  expanded = false,
  onConfirmReceived,
  confirming = false,
}: SafetyAlertCardProps) {
  const tone = ALERT_SEVERITY_CONFIG[alert.severity].tone;

  const SeverityIcon =
    alert.severity === "HIGH"
      ? AlertTriangle
      : alert.severity === "ADVISORY"
        ? Info
        : CheckCircle2;

  const accentBorderClass =
    alert.severity === "HIGH"
      ? "border-l-4 border-l-danger"
      : alert.severity === "ADVISORY"
        ? "border-l-4 border-l-warning"
        : "";

  return (
    <SurfaceCard
      elevation="raised"
      padding="md"
      className={`space-y-3 ${accentBorderClass}`.trim()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={tone}>
            <SeverityIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{severityLabel}</span>
          </StatusBadge>
          {alert.isDemo && (
            <span className="text-[11px] font-medium text-text-muted">
              {sampleTagLabel}
            </span>
          )}
        </div>
        <span className="text-[12px] text-text-muted">
          {publishedLabel}: {alert.publishedAtLabel}
        </span>
      </div>

      <div>
        <h3 className="text-[15px] font-semibold text-foreground leading-snug">
          {alert.title}
        </h3>
        <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
          <MapPin className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>
            {localityLabel}: {alert.affectedLocality}
          </span>
        </p>
      </div>

      <p className="text-[13px] text-text-secondary leading-relaxed">
        {alert.summary}
      </p>

      {expanded && alert.guidanceSteps.length > 0 && (
        <div className="gs-surface-soft rounded-xl p-3.5 space-y-2">
          <p className="text-[12px] font-semibold text-foreground">
            {guidanceHeading}
          </p>
          <ul className="space-y-1.5 text-[12px] text-text-secondary">
            {alert.guidanceSteps.map((step) => (
              <li key={step} className="flex items-start gap-2">
                <span
                  className="mt-1.5 h-1.5 w-1.5 rounded-full bg-primary shrink-0"
                  aria-hidden="true"
                />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(onViewDetails && actionLabel) || onConfirmReceived ? (
        <div className="flex flex-wrap items-center gap-2">
          {onViewDetails && actionLabel ? (
            <button
              type="button"
              onClick={() => onViewDetails(alert)}
              className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              {actionLabel}
            </button>
          ) : null}

          {onConfirmReceived ? (
            alert.acknowledgedByUser ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary-soft px-3 py-1.5 text-[12px] font-medium text-primary">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Receipt Confirmed</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={confirming}
                onClick={() => void onConfirmReceived(alert.id)}
                className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{confirming ? "Confirming..." : "Confirm Receipt"}</span>
              </button>
            )
          ) : null}
        </div>
      ) : null}
    </SurfaceCard>
  );
}
