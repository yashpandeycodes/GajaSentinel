"use client";

import { useState } from "react";
import { AlertCircle, Info, Loader2, ShieldAlert } from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useCitizen } from "@/hooks/use-citizen";
import { useLocale } from "@/hooks/use-locale";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";
import type { SafetyAlert } from "@/types";
import { SafetyAlertCard } from "./safety-alert-card";
import { SafetyGuidelinesPanel } from "./safety-guidelines-panel";

export function SafetyAlertsView() {
  const {
    alerts,
    loading,
    error,
    isDemoData,
    refreshData,
    confirmAlertReceived,
  } = useCitizen();
  const { locale } = useLocale();
  const messages = getCitizenMessages(locale);

  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(
    alerts[0]?.id ?? null,
  );
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const handleConfirmAlert = async (alertId: string) => {
    setConfirmingId(alertId);
    try {
      await confirmAlertReceived(alertId);
    } finally {
      setConfirmingId(null);
    }
  };

  const activeAlerts = alerts.filter((alert) => alert.isActive);
  const previousAlerts = alerts.filter((alert) => !alert.isActive);

  const toggleExpand = (alert: SafetyAlert) => {
    setExpandedAlertId((prev) => (prev === alert.id ? null : alert.id));
  };

  return (
    <div className="space-y-6">
      <header className="space-y-2.5 border-b border-border pb-4">
        <p className="text-[13px] font-medium text-primary">
          {messages.dashboard.portalLabel}
        </p>
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
          {messages.alerts.pageTitle}
        </h1>
        <p className="text-[14px] text-text-secondary max-w-2xl">
          {messages.alerts.pageSubtitle}
        </p>

        {isDemoData && (
          <div className="gs-surface-soft inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12px] text-text-secondary">
            <Info className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            <span>{messages.alerts.demoBanner}</span>
          </div>
        )}
      </header>

      {/* Public Safety & Privacy Note */}
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-secondary/70 p-3.5 text-[12px] text-text-secondary leading-relaxed">
        <ShieldAlert
          className="h-4 w-4 text-primary shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <span>{messages.alerts.publicPrivacyNote}</span>
      </div>

      {/* Active Advisories */}
      <section aria-labelledby="active-alerts-heading" className="space-y-3">
        <h2
          id="active-alerts-heading"
          className="text-[17px] font-semibold text-foreground"
        >
          {messages.alerts.activeSectionTitle}
        </h2>

        {loading ? (
          <SurfaceCard elevation="soft" padding="md">
            <div className="flex items-center gap-2.5 text-[13px] text-text-secondary">
              <Loader2
                className="h-4 w-4 animate-spin text-primary shrink-0"
                aria-hidden="true"
              />
              <span>{messages.alerts.loadingAlertsText}</span>
            </div>
          </SurfaceCard>
        ) : error ? (
          <SurfaceCard elevation="soft" padding="md" className="space-y-2.5">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="h-4 w-4 text-warning shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="text-[13px] font-semibold text-foreground">
                  {messages.alerts.errorAlertsTitle}
                </p>
                <p className="mt-0.5 text-[12px] text-text-secondary">
                  {error.message}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshData()}
              className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              {messages.myReports.retryButton}
            </button>
          </SurfaceCard>
        ) : activeAlerts.length === 0 ? (
          <SurfaceCard elevation="soft" padding="md">
            <p className="text-[13px] text-text-secondary">
              {messages.alerts.noActiveAlerts}
            </p>
          </SurfaceCard>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {activeAlerts.map((alert) => {
              const isExpanded = expandedAlertId === alert.id;
              return (
                <SafetyAlertCard
                  key={alert.id}
                  alert={alert}
                  severityLabel={messages.labels.alertSeverity[alert.severity]}
                  localityLabel={messages.alerts.localityLabel}
                  publishedLabel={messages.alerts.publishedLabel}
                  guidanceHeading={messages.alerts.guidanceHeading}
                  sampleTagLabel={messages.alerts.sampleAlertLabel}
                  expanded={isExpanded}
                  actionLabel={
                    isExpanded
                      ? messages.dashboard.closeDetails
                      : messages.dashboard.viewDetails
                  }
                  onViewDetails={toggleExpand}
                  onConfirmReceived={handleConfirmAlert}
                  confirming={confirmingId === alert.id}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Previous Advisories */}
      {previousAlerts.length > 0 && (
        <section
          aria-labelledby="previous-alerts-heading"
          className="space-y-3"
        >
          <h2
            id="previous-alerts-heading"
            className="text-[17px] font-semibold text-foreground"
          >
            {messages.alerts.previousSectionTitle}
          </h2>
          <div className="grid grid-cols-1 gap-4">
            {previousAlerts.map((alert) => {
              const isExpanded = expandedAlertId === alert.id;
              return (
                <SafetyAlertCard
                  key={alert.id}
                  alert={alert}
                  severityLabel={messages.labels.alertSeverity[alert.severity]}
                  localityLabel={messages.alerts.localityLabel}
                  publishedLabel={messages.alerts.publishedLabel}
                  guidanceHeading={messages.alerts.guidanceHeading}
                  sampleTagLabel={messages.alerts.sampleAlertLabel}
                  expanded={isExpanded}
                  actionLabel={
                    isExpanded
                      ? messages.dashboard.closeDetails
                      : messages.dashboard.viewDetails
                  }
                  onViewDetails={toggleExpand}
                  onConfirmReceived={handleConfirmAlert}
                  confirming={confirmingId === alert.id}
                />
              );
            })}
          </div>
        </section>
      )}

      <p className="text-[12px] text-text-muted">
        {messages.dashboard.alertAbsenceDisclaimer}
      </p>

      <SafetyGuidelinesPanel />
    </div>
  );
}
