"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bell,
  BellOff,
  Info,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { useCitizen } from "@/hooks/use-citizen";
import { useLocale } from "@/hooks/use-locale";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { getCitizenReportingAdapter } from "@/lib/citizen/citizen-service";
import { DemoCitizenAdapter } from "@/lib/citizen/demo-citizen-adapter";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";
import type { SafetyAlert } from "@/types";
import type { AlertAckResponseType } from "@/types/citizen";
import { SafetyAlertCard } from "./safety-alert-card";
import { SafetyGuidelinesPanel } from "./safety-guidelines-panel";

function getInitialNotificationPermission():
  | NotificationPermission
  | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return window.Notification.permission;
}

export function SafetyAlertsView() {
  const { session } = useAuth();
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
  const [localAckMap, setLocalAckMap] = useState<
    Record<string, AlertAckResponseType>
  >({});
  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | "unsupported"
  >(getInitialNotificationPermission);
  const [pushOptIn, setPushOptIn] = useState<boolean>(
    () => getInitialNotificationPermission() === "granted",
  );
  const seenAlertIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!pushOptIn || notifPermission !== "granted") {
      seenAlertIdsRef.current = new Set(alerts.map((a) => a.id));
      return;
    }
    if (seenAlertIdsRef.current === null) {
      seenAlertIdsRef.current = new Set(alerts.map((a) => a.id));
      return;
    }
    const newlyArrived = alerts.filter(
      (a) => a.isActive && !seenAlertIdsRef.current?.has(a.id),
    );
    for (const item of newlyArrived) {
      try {
        new window.Notification(item.title, {
          body: `${item.affectedLocality}: ${item.summary}`,
        });
      } catch {
        // Ignore browser notification exceptions in restricted frames
      }
      seenAlertIdsRef.current.add(item.id);
    }
  }, [alerts, pushOptIn, notifPermission]);

  const handleTogglePush = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifPermission("unsupported");
      return;
    }
    if (pushOptIn) {
      setPushOptIn(false);
      return;
    }
    if (window.Notification.permission === "granted") {
      setNotifPermission("granted");
      setPushOptIn(true);
      return;
    }
    const result = await window.Notification.requestPermission();
    setNotifPermission(result);
    setPushOptIn(result === "granted");
  };

  const handleConfirmAlert = async (
    alertId: string,
    responseType: AlertAckResponseType = "RECEIVED",
  ) => {
    setConfirmingId(alertId);
    setLocalAckMap((prev) => ({ ...prev, [alertId]: responseType }));
    try {
      if (isDemoData && session) {
        const adapter = getCitizenReportingAdapter(session);
        if (adapter instanceof DemoCitizenAdapter) {
          await adapter.confirmAlertReceived(alertId, responseType);
          await refreshData();
          return;
        }
      }
      if (!isDemoData) {
        await fetch(API_ENDPOINTS.alerts.acknowledge, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ alertId, responseType }),
        });
        await refreshData();
        return;
      }
      await confirmAlertReceived(alertId);
    } finally {
      setConfirmingId(null);
    }
  };

  const enrichedAlerts = alerts.map((alert) => {
    const localResp = localAckMap[alert.id];
    return localResp
      ? {
          ...alert,
          acknowledgedByUser: true,
          myResponseType: localResp,
          ackResponseType: localResp,
        }
      : alert;
  });

  const activeAlerts = enrichedAlerts.filter((alert) => alert.isActive);
  const previousAlerts = enrichedAlerts.filter((alert) => !alert.isActive);

  const toggleExpand = (alert: SafetyAlert) => {
    setExpandedAlertId((prev) => (prev === alert.id ? null : alert.id));
  };

  return (
    <div className="space-y-6">
      <header className="space-y-2.5 border-b border-border pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-primary">
              {messages.dashboard.portalLabel}
            </p>
            <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
              {messages.alerts.pageTitle}
            </h1>
            <p className="text-[14px] text-text-secondary max-w-2xl">
              {messages.alerts.pageSubtitle}
            </p>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-1">
            <button
              type="button"
              disabled={notifPermission === "unsupported" || notifPermission === "denied"}
              onClick={() => void handleTogglePush()}
              className={`inline-flex min-h-9 items-center gap-2 rounded-xl px-3.5 py-1.5 text-[12px] font-medium transition-colors disabled:opacity-55 ${
                pushOptIn && notifPermission === "granted"
                  ? "border border-[#CADCCA] bg-primary-soft text-primary"
                  : "gs-btn-secondary"
              }`}
            >
              {pushOptIn && notifPermission === "granted" ? (
                <Bell className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              ) : (
                <BellOff className="h-3.5 w-3.5 text-text-secondary" aria-hidden="true" />
              )}
              <span>
                {notifPermission === "unsupported"
                  ? "Browser Notifications Unsupported"
                  : notifPermission === "denied"
                    ? "Notifications Blocked in Browser"
                    : pushOptIn && notifPermission === "granted"
                      ? "Browser Notifications Enabled"
                      : "Enable Browser Notifications"}
              </span>
            </button>
          </div>
        </div>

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
                  locale={locale}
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
                  locale={locale}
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
