"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Loader2,
  MapPin,
  Search,
  Send,
  X,
} from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useCitizen } from "@/hooks/use-citizen";
import { useLocale } from "@/hooks/use-locale";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";
import type { ReportStatus, SightingReport } from "@/types";
import { ReportStatusBadge } from "./report-status-badge";

const STATUS_FILTERS: readonly ("ALL" | ReportStatus)[] = [
  "ALL",
  "SUBMITTED",
  "UNDER_REVIEW",
  "VERIFIED",
  "UNABLE_TO_VERIFY",
  "RESOLVED",
];

function formatDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function ReportHistory() {
  const { reports, loading, error, isDemoData, refreshData } = useCitizen();
  const { locale } = useLocale();
  const messages = getCitizenMessages(locale);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ReportStatus>("ALL");
  const [selectedReport, setSelectedReport] = useState<SightingReport | null>(
    null,
  );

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

  const filteredReports = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return [...reports]
      .sort(
        (a, b) => Date.parse(b.submittedAtIso) - Date.parse(a.submittedAtIso),
      )
      .filter((report) => {
        const matchesStatus =
          statusFilter === "ALL" || report.reportStatus === statusFilter;
        const matchesQuery =
          !normalizedQuery ||
          report.id.toLowerCase().includes(normalizedQuery) ||
          report.localityName.toLowerCase().includes(normalizedQuery) ||
          (report.districtOrBlock?.toLowerCase().includes(normalizedQuery) ??
            false);
        return matchesStatus && matchesQuery;
      });
  }, [reports, query, statusFilter]);

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            {messages.dashboard.portalLabel}
          </p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            {messages.myReports.pageTitle}
          </h1>
          <p className="mt-1 text-[14px] text-text-secondary">
            {messages.myReports.pageSubtitle}
          </p>
        </div>

        <Link
          href="/citizen/report-sighting"
          className="gs-btn-primary inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium shrink-0"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span>{messages.dashboard.primaryCtaButton}</span>
        </Link>
      </header>

      {isDemoData && (
        <p className="text-[12px] text-text-muted">
          {messages.dashboard.demoBanner}
        </p>
      )}

      {/* Search & Status Filters */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={messages.myReports.searchPlaceholder}
            aria-label={messages.myReports.searchPlaceholder}
            className="gs-surface-recessed h-10 w-full rounded-xl pl-10 pr-3.5 text-[13px] text-foreground placeholder:text-text-muted"
          />
        </div>

        <div
          role="group"
          aria-label="Filter reports by status"
          className="flex flex-wrap gap-2"
        >
          {STATUS_FILTERS.map((status) => {
            const active = statusFilter === status;
            const label =
              status === "ALL"
                ? messages.myReports.allStatusesFilter
                : messages.labels.reportStatus[status];
            return (
              <button
                key={status}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(status)}
                className={`rounded-xl px-3 py-1.5 text-[12px] font-medium border transition-colors ${
                  active
                    ? "bg-primary-soft text-primary border-[#B7D0BC]"
                    : "gs-btn-secondary"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading State */}
      {loading && (
        <SurfaceCard elevation="soft" padding="md">
          <div className="flex items-center gap-2.5 text-[13px] text-text-secondary">
            <Loader2
              className="h-4 w-4 animate-spin text-primary"
              aria-hidden="true"
            />
            <span>{messages.myReports.loadingText}</span>
          </div>
        </SurfaceCard>
      )}

      {/* Error State */}
      {!loading && error && (
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-start gap-2.5 text-danger">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-[15px] font-semibold text-foreground">
                {messages.myReports.errorTitle}
              </h2>
              <p className="mt-1 text-[13px] text-text-secondary">
                {error.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshData()}
            className="gs-btn-secondary rounded-xl px-3.5 py-2 text-[12px] font-medium"
          >
            {messages.myReports.retryButton}
          </button>
        </SurfaceCard>
      )}

      {/* Empty State */}
      {!loading && !error && filteredReports.length === 0 && (
        <SurfaceCard elevation="soft" padding="lg" className="text-center space-y-2">
          <h2 className="text-[16px] font-semibold text-foreground">
            {messages.myReports.emptyTitle}
          </h2>
          <p className="text-[13px] text-text-secondary">
            {messages.myReports.emptyDescription}
          </p>
        </SurfaceCard>
      )}

      {/* Report List (Responsive Cards) */}
      {!loading && !error && filteredReports.length > 0 && (
        <div className="grid grid-cols-1 gap-3.5">
          {filteredReports.map((report) => {
            const attachments: string[] = [];
            if (report.hasPhotoEvidence) {
              attachments.push(messages.myReports.photoAttached);
            }
            if (report.hasVoiceEvidence) {
              attachments.push(messages.myReports.voiceAttached);
            }
            if (report.hasGpsCoordinates) {
              attachments.push(messages.myReports.gpsAttached);
            }

            return (
              <SurfaceCard
                key={report.id}
                elevation="raised"
                padding="md"
                className="space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-semibold text-foreground gs-tabular">
                      {report.id}
                    </span>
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

                  <span className="text-[12px] text-text-muted gs-tabular">
                    {messages.myReports.observedAtLabel}:{" "}
                    {formatDateTime(report.observedAtIso)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="inline-flex items-center gap-1.5 text-[14px] font-medium text-foreground">
                      <MapPin
                        className="h-4 w-4 text-primary shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {report.localityName}
                        {report.districtOrBlock
                          ? ` · ${report.districtOrBlock}`
                          : ""}
                      </span>
                    </p>
                    <p className="text-[12px] text-text-secondary">
                      {messages.labels.herdCount[report.elephantCount]} ·{" "}
                      {messages.labels.direction[report.movementDirection]} ·{" "}
                      {attachments.length > 0
                        ? attachments.join(", ")
                        : messages.myReports.noAttachments}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedReport(report)}
                    className="gs-btn-secondary rounded-xl px-3.5 py-2 text-[12px] font-medium shrink-0"
                  >
                    {messages.dashboard.viewDetails}
                  </button>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      {/* Report Details Modal */}
      {selectedReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-details-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 backdrop-blur-[2px] p-4"
        >
          <SurfaceCard
            elevation="raised"
            padding="lg"
            className="w-full max-w-lg space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-border-subtle pb-3">
              <div>
                <span className="font-mono text-[12px] text-text-muted">
                  {selectedReport.id}
                </span>
                <h2
                  id="report-details-modal-title"
                  className="text-[18px] font-semibold text-foreground"
                >
                  {selectedReport.localityName}
                </h2>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <div>
                <div className="text-[11px] text-text-muted">
                  {messages.myReports.observedAtLabel}
                </div>
                <div className="font-medium text-foreground gs-tabular">
                  {formatDateTime(selectedReport.observedAtIso)}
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
              <div className="gs-surface-soft rounded-xl p-3 text-[13px] text-text-secondary leading-relaxed">
                {selectedReport.description}
              </div>
            )}

            {selectedReport.officerNote && (
              <div className="gs-surface-soft rounded-xl p-3 space-y-1">
                <div className="text-[11px] font-semibold text-foreground">
                  {messages.myReports.officerNoteLabel}
                </div>
                <p className="text-[13px] text-text-secondary">
                  {selectedReport.officerNote}
                </p>
              </div>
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
