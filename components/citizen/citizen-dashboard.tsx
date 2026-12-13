"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ClipboardList,
  Clock,
  Info,
  MapPin,
  Send,
  ShieldAlert,
  X,
} from "lucide-react";
import { SectionHeader } from "@/components/shared/section-header";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { useCitizen } from "@/hooks/use-citizen";
import { useLocale } from "@/hooks/use-locale";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";
import type { SafetyAlert, SightingReport } from "@/types";
import { ReportStatusBadge } from "./report-status-badge";
import { ReportSummaryCard } from "./report-summary-card";
import { SafetyAlertCard } from "./safety-alert-card";
import { SafetyGuidelinesPanel } from "./safety-guidelines-panel";

function formatLocalDateTime(iso: string): string {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return iso;
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function CitizenDashboard() {
  const { session } = useAuth();
  const { reports, alerts, isDemoData, confirmAlertReceived } = useCitizen();
  const { locale } = useLocale();
  const messages = getCitizenMessages(locale);

  const [selectedReport, setSelectedReport] = useState<SightingReport | null>(
    null,
  );
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedReport) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedReport(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedReport]);

  const userName =
    session?.user.fullName ?? messages.dashboard.greetingDefaultName;
  const userLocality = session?.user.areaLabel;

  const totalReports = reports.length;
  const awaitingVerification = reports.filter(
    (r) =>
      r.verificationStatus === "PENDING_VERIFICATION" ||
      r.verificationStatus === "UNDER_REVIEW",
  ).length;
  const verifiedReports = reports.filter(
    (r) =>
      r.verificationStatus === "VERIFIED" ||
      r.verificationStatus === "RESOLVED",
  ).length;
  const activeAlerts = alerts.filter((a) => a.isActive);

  const recentReports = reports.slice(0, 3);
  const nearbyAlerts = activeAlerts.slice(0, 2);

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <header className="space-y-3 border-b border-border pb-5">
        <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-primary">
          <span>{messages.dashboard.portalLabel}</span>
          {userLocality && (
            <>
              <span className="text-text-muted">·</span>
              <span className="inline-flex items-center gap-1 text-text-secondary">
                <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {userLocality}
              </span>
            </>
          )}
        </div>

        <h1 className="text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
          {messages.dashboard.greetingPrefix} {userName}
        </h1>
        <p className="text-[14px] text-text-secondary max-w-2xl">
          {messages.dashboard.supportingText}
        </p>

        {isDemoData && (
          <div className="gs-surface-soft inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12px] text-text-secondary">
            <Info
              className="h-4 w-4 text-primary shrink-0"
              aria-hidden="true"
            />
            <span>{messages.dashboard.demoBanner}</span>
          </div>
        )}
      </header>

      {/* Primary Action: Report an Elephant Sighting */}
      <section aria-label={messages.dashboard.primaryCtaTitle}>
        <div className="rounded-2xl bg-primary text-white p-5 sm:p-6 shadow-floating border border-primary-hover">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 border border-white/20">
                <Send className="h-5 w-5 text-white" aria-hidden="true" />
              </div>
              <div className="max-w-xl">
                <h2 className="text-[18px] sm:text-[20px] font-semibold tracking-tight text-white">
                  {messages.dashboard.primaryCtaTitle}
                </h2>
                <p className="mt-1 text-[13px] sm:text-[14px] text-white/85 leading-relaxed">
                  {messages.dashboard.primaryCtaDescription}
                </p>
              </div>
            </div>

            <Link
              href="/citizen/report-sighting"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#FCFCFA] px-5 py-2.5 text-[14px] font-semibold text-[#1B4934] hover:bg-[#E2EDE4] transition-colors shrink-0 shadow-sm"
            >
              <span>{messages.dashboard.primaryCtaButton}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Quick Actions */}
      <section aria-label={messages.dashboard.quickActionsTitle}>
        <h2 className="text-[14px] font-semibold text-foreground mb-3">
          {messages.dashboard.quickActionsTitle}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Link
            href="/citizen/report-sighting"
            className="gs-floating rounded-xl p-3.5 flex items-center gap-2.5 text-[13px] font-medium text-foreground"
          >
            <Send className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            <span className="truncate">
              {messages.dashboard.quickActions.report}
            </span>
          </Link>

          <Link
            href="/citizen/my-reports"
            className="gs-floating rounded-xl p-3.5 flex items-center gap-2.5 text-[13px] font-medium text-foreground"
          >
            <ClipboardList
              className="h-4 w-4 text-olive shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">
              {messages.dashboard.quickActions.myReports}
            </span>
          </Link>

          <Link
            href="/citizen/alerts"
            className="gs-floating rounded-xl p-3.5 flex items-center gap-2.5 text-[13px] font-medium text-foreground"
          >
            <Bell className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
            <span className="truncate">
              {messages.dashboard.quickActions.alerts}
            </span>
          </Link>

          <a
            href="#guidelines"
            className="gs-floating rounded-xl p-3.5 flex items-center gap-2.5 text-[13px] font-medium text-foreground"
          >
            <ShieldAlert
              className="h-4 w-4 text-primary shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">
              {messages.dashboard.quickActions.guidelines}
            </span>
          </a>
        </div>
      </section>

      {/* Personal Report Summary */}
      <section aria-label={messages.dashboard.summaryTitle}>
        <h2 className="text-[16px] font-semibold text-foreground mb-3">
          {messages.dashboard.summaryTitle}
        </h2>
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <ReportSummaryCard
            label={messages.dashboard.summaryCards.totalReports}
            value={totalReports}
            icon={<ClipboardList className="h-4 w-4" aria-hidden="true" />}
          />
          <ReportSummaryCard
            label={messages.dashboard.summaryCards.awaitingVerification}
            value={awaitingVerification}
            icon={<Clock className="h-4 w-4" aria-hidden="true" />}
            iconContainerClass="bg-[#F8F0DF] text-warning border-[#EAD7B1]"
          />
          <ReportSummaryCard
            label={messages.dashboard.summaryCards.verifiedReports}
            value={verifiedReports}
            icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
            iconContainerClass="bg-primary-soft text-primary border-[#CADCCA]"
          />
          <ReportSummaryCard
            label={messages.dashboard.summaryCards.activeAlerts}
            value={activeAlerts.length}
            icon={<Bell className="h-4 w-4" aria-hidden="true" />}
            iconContainerClass="bg-[#F9EAEA] text-danger border-[#ECCACA]"
          />
        </div>
      </section>

      {/* Recent Reports & Nearby Safety Alerts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Recent Reports */}
        <SurfaceCard elevation="raised" padding="md" className="space-y-4">
          <SectionHeader
            title={messages.dashboard.recentReportsTitle}
            subtitle={messages.dashboard.recentReportsSubtitle}
            action={
              <Link
                href="/citizen/my-reports"
                className="text-[12px] font-medium text-primary hover:text-primary-hover inline-flex items-center gap-1"
              >
                <span>{messages.dashboard.viewAllReports}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          />

          {recentReports.length === 0 ? (
            <p className="gs-surface-soft rounded-xl p-4 text-[13px] text-text-secondary">
              {messages.dashboard.noReportsYet}
            </p>
          ) : (
            <div className="divide-y divide-border-subtle">
              {recentReports.map((report) => (
                <article
                  key={report.id}
                  className="py-3.5 first:pt-0 last:pb-0 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-semibold text-foreground gs-tabular">
                      {report.id}
                    </span>
                    <span className="text-[11px] text-text-muted gs-tabular">
                      {formatLocalDateTime(report.observedAtIso)}
                    </span>
                  </div>

                  <p className="text-[13px] font-medium text-foreground">
                    {report.localityName}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ReportStatusBadge
                        kind="report"
                        status={report.reportStatus}
                        label={
                          report.submissionStatus === "DEMO_SUBMITTED"
                            ? messages.myReports.submittedDemoTag
                            : messages.labels.reportStatus[report.reportStatus]
                        }
                      />
                      <ReportStatusBadge
                        kind="verification"
                        status={report.verificationStatus}
                        label={
                          messages.labels.verificationStatus[
                            report.verificationStatus
                          ]
                        }
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedReport(report)}
                      className="text-[12px] font-medium text-primary hover:text-primary-hover"
                    >
                      {messages.dashboard.viewDetails}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </SurfaceCard>

        {/* Nearby Safety Alerts */}
        <div className="space-y-3">
          <SectionHeader
            title={messages.dashboard.nearbyAlertsTitle}
            subtitle={messages.dashboard.nearbyAlertsSubtitle}
            action={
              <Link
                href="/citizen/alerts"
                className="text-[12px] font-medium text-primary hover:text-primary-hover inline-flex items-center gap-1"
              >
                <span>{messages.dashboard.viewAllAlerts}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          />

          {nearbyAlerts.map((alert: SafetyAlert) => {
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
                onViewDetails={(clicked) =>
                  setExpandedAlertId((prev) =>
                    prev === clicked.id ? null : clicked.id,
                  )
                }
                onConfirmReceived={async (id) => {
                  await confirmAlertReceived(id);
                }}
              />
            );
          })}

          <p className="text-[12px] text-text-muted leading-relaxed">
            {messages.dashboard.alertAbsenceDisclaimer}
          </p>
        </div>
      </div>

      {/* Safety Guidelines */}
      <SafetyGuidelinesPanel />

      {/* Report Details Drawer/Modal */}
      {selectedReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dashboard-report-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 backdrop-blur-[2px] p-4"
        >
          <SurfaceCard
            elevation="raised"
            padding="lg"
            className="w-full max-w-lg space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
              <div>
                <span className="font-mono text-[12px] text-text-muted">
                  {selectedReport.id}
                </span>
                <h3
                  id="dashboard-report-modal-title"
                  className="text-[17px] font-semibold text-foreground"
                >
                  {selectedReport.localityName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                aria-label={messages.dashboard.closeDetails}
                className="gs-floating rounded-lg p-1.5 text-text-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div>
                <div className="text-[11px] text-text-muted">
                  {messages.myReports.observedAtLabel}
                </div>
                <div className="font-medium text-foreground gs-tabular">
                  {formatLocalDateTime(selectedReport.observedAtIso)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-text-muted">
                  {messages.reportForm.details.countLabel}
                </div>
                <div className="font-medium text-foreground">
                  {messages.labels.herdCount[selectedReport.elephantCount]}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-text-muted mb-1">
                  {messages.myReports.submissionStatusLabel}
                </div>
                <ReportStatusBadge
                  kind="report"
                  status={selectedReport.reportStatus}
                  label={
                    selectedReport.submissionStatus === "DEMO_SUBMITTED"
                      ? messages.myReports.submittedDemoTag
                      : messages.labels.reportStatus[selectedReport.reportStatus]
                  }
                />
              </div>
              <div>
                <div className="text-[11px] text-text-muted mb-1">
                  {messages.myReports.verificationStatusLabel}
                </div>
                <ReportStatusBadge
                  kind="verification"
                  status={selectedReport.verificationStatus}
                  label={
                    messages.labels.verificationStatus[
                      selectedReport.verificationStatus
                    ]
                  }
                />
              </div>
            </div>

            {selectedReport.description && (
              <p className="gs-surface-soft rounded-xl p-3 text-[13px] text-text-secondary leading-relaxed">
                {selectedReport.description}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="gs-btn-secondary rounded-xl px-4 py-2 text-[13px] font-medium"
              >
                {messages.dashboard.closeDetails}
              </button>
            </div>
          </SurfaceCard>
        </div>
      )}
    </div>
  );
}
