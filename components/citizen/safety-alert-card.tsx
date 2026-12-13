import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  Info,
  Languages,
  MapPin,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { ALERT_SEVERITY_CONFIG } from "@/config/citizen-statuses";
import type { SupportedLocale } from "@/config/locales";
import type { SafetyAlert } from "@/types";
import type { AlertAckResponseType } from "@/types/citizen";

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
  onConfirmReceived?: (
    alertId: string,
    responseType?: AlertAckResponseType,
  ) => void | Promise<void>;
  confirming?: boolean;
  locale?: SupportedLocale;
}

const ACK_OPTION_LABELS: Record<
  SupportedLocale,
  Record<AlertAckResponseType, string>
> = {
  en: {
    RECEIVED: "Received",
    UNDERSTOOD: "Understood",
    NEED_ASSISTANCE: "Need Assistance",
  },
  or: {
    RECEIVED: "ପ୍ରାପ୍ତ ହୋଇଛି (Received)",
    UNDERSTOOD: "ବୁଝିପାରିଲି (Understood)",
    NEED_ASSISTANCE: "ସହାୟତା ଆବଶ୍ୟକ (Need Assistance)",
  },
};

function formatExpiryLabel(expiryIso: string): {
  label: string;
  isExpired: boolean;
} {
  const ms = Date.parse(expiryIso);
  if (Number.isNaN(ms)) {
    return { label: expiryIso, isExpired: false };
  }
  const isExpired = ms <= Date.now();
  const formatted = new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return {
    label: isExpired ? `Expired ${formatted}` : `Valid until ${formatted}`,
    isExpired,
  };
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
  locale = "en",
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

  const activeAck: AlertAckResponseType | undefined =
    alert.myResponseType ??
    alert.ackResponseType ??
    (alert.acknowledgedByUser ? "RECEIVED" : undefined);

  const expiryInfo = alert.expiryIso
    ? formatExpiryLabel(alert.expiryIso)
    : null;

  const ackLabels = ACK_OPTION_LABELS[locale] ?? ACK_OPTION_LABELS.en;
  const ackDisclaimer =
    locale === "or"
      ? "ସୂଚନା ଗ୍ରହଣ ନିଶ୍ଚିତ କରିବା କେବଳ ସତର୍କତା ପହଞ୍ଚିଥିବା ସୂଚାଏ; ଏହା ଶାରୀରିକ ସୁରକ୍ଷାର ନିଶ୍ଚିତତା ନୁହେଁ।"
      : "Acknowledging receipt confirms alert delivery only and is not a confirmation of physical safety.";

  const primaryTitle =
    locale === "or" && alert.odiaTitle ? alert.odiaTitle : alert.title;
  const secondaryTitle =
    locale === "or" && alert.odiaTitle
      ? alert.title
      : alert.odiaTitle ?? undefined;

  const primarySummary =
    locale === "or" && alert.odiaMessage ? alert.odiaMessage : alert.summary;
  const secondarySummary =
    locale === "or" && alert.odiaMessage
      ? alert.summary
      : alert.odiaMessage ?? undefined;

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
          {alert.status === "CANCELLED" && (
            <StatusBadge tone="neutral">All-Clear / Cancelled</StatusBadge>
          )}
          {expiryInfo && (
            <span
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                expiryInfo.isExpired
                  ? "border-border bg-surface-secondary text-text-muted"
                  : "border-[#CADCCA] bg-primary-soft text-primary"
              }`}
            >
              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{expiryInfo.label}</span>
            </span>
          )}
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
          {primaryTitle}
        </h3>
        {secondaryTitle && (
          <p className="mt-0.5 inline-flex items-center gap-1.5 text-[13px] font-medium text-text-secondary">
            <Languages className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>{secondaryTitle}</span>
          </p>
        )}
        <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
          <MapPin className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <span>
            {localityLabel}: {alert.affectedLocality}
          </span>
        </p>

        {alert.affectedVillages && alert.affectedVillages.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {alert.affectedVillages.map((village) => (
              <span
                key={village}
                className="rounded-lg border border-border bg-surface-secondary px-2 py-0.5 text-[11px] text-text-secondary"
              >
                {village}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-[13px] text-text-secondary leading-relaxed">
          {primarySummary}
        </p>
        {secondarySummary && (
          <p className="rounded-xl border border-border-subtle bg-surface-secondary/50 px-3 py-2 text-[12px] text-text-secondary leading-relaxed">
            {secondarySummary}
          </p>
        )}
      </div>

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
        <div className="space-y-2 pt-1">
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

            {onConfirmReceived
              ? (["RECEIVED", "UNDERSTOOD", "NEED_ASSISTANCE"] as const).map(
                  (option) => {
                    const isSelected = activeAck === option;
                    const isAssistance = option === "NEED_ASSISTANCE";
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={confirming}
                        onClick={() => void onConfirmReceived(alert.id, option)}
                        aria-pressed={isSelected}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium transition-colors disabled:opacity-60 ${
                          isSelected
                            ? isAssistance
                              ? "border border-[#ECCACA] bg-[#F9EAEA] text-danger"
                              : "border border-primary/40 bg-primary-soft text-primary"
                            : isAssistance
                              ? "border border-[#ECCACA] bg-surface text-danger hover:bg-[#F9EAEA]"
                              : "gs-btn-secondary"
                        }`}
                      >
                        {isAssistance ? (
                          <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {confirming && isSelected
                            ? "Saving..."
                            : ackLabels[option]}
                        </span>
                      </button>
                    );
                  },
                )
              : null}
          </div>

          {onConfirmReceived && (
            <p className="text-[11px] text-text-muted leading-snug">
              {ackDisclaimer}
            </p>
          )}
        </div>
      ) : null}
    </SurfaceCard>
  );
}
