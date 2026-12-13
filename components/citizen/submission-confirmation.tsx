import Link from "next/link";
import {
  CheckCircle2,
  ClipboardList,
  FileAudio,
  Home,
  Info,
  Sparkles,
} from "lucide-react";
import { SurfaceCard } from "@/components/shared/surface-card";
import type { CitizenMessages } from "@/lib/i18n/citizen-messages";
import type { SubmissionResult } from "@/types";
import { ReportStatusBadge } from "./report-status-badge";

interface SubmissionConfirmationProps {
  result: SubmissionResult;
  messages: CitizenMessages;
}

export function SubmissionConfirmation({
  result,
  messages,
}: SubmissionConfirmationProps) {
  const { report, isDemo } = result;

  return (
    <SurfaceCard elevation="raised" padding="lg" className="max-w-2xl space-y-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft border border-[#CADCCA] text-primary">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight text-foreground">
            {isDemo
              ? messages.reportForm.confirmation.demoTitle
              : messages.reportForm.confirmation.title}
          </h2>
          <p className="mt-1 text-[13px] text-text-secondary">{result.notice}</p>
        </div>
      </div>

      <div className="gs-surface-soft rounded-2xl p-4 grid grid-cols-1 gap-3 sm:grid-cols-3 text-[13px]">
        <div>
          <div className="text-[11px] text-text-muted">
            {messages.reportForm.confirmation.referenceIdLabel}
          </div>
          <div className="mt-1 font-mono font-semibold text-foreground gs-tabular">
            {report.id}
          </div>
        </div>

        <div>
          <div className="text-[11px] text-text-muted mb-1">
            {messages.reportForm.confirmation.submissionStatusLabel}
          </div>
          <ReportStatusBadge
            kind="report"
            status={report.reportStatus}
            label={
              report.submissionStatus === "DEMO_SUBMITTED"
                ? messages.myReports.submittedDemoTag
                : messages.labels.reportStatus[report.reportStatus]
            }
          />
        </div>

        <div>
          <div className="text-[11px] text-text-muted mb-1">
            {messages.reportForm.confirmation.verificationStatusLabel}
          </div>
          <ReportStatusBadge
            kind="verification"
            status={report.verificationStatus}
            label={messages.labels.verificationStatus[report.verificationStatus]}
          />
        </div>
      </div>

      {(result.voiceTranscript ||
        result.voiceTranslatedSummary ||
        result.voiceOdiaSummary ||
        result.imageAssessmentSummary) && (
        <div className="gs-surface-soft rounded-2xl p-4 space-y-3 border border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span className="text-[13px] font-semibold text-foreground">
                AI Evidence Screening Summary (Advisory)
              </span>
            </div>
            {result.voiceDetectedLanguage && (
              <span className="rounded-lg border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                Language: {result.voiceDetectedLanguage}
              </span>
            )}
          </div>

          {result.voiceTranscript && (
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-text-muted">
                <FileAudio className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>Voice transcript</span>
              </p>
              <p className="text-[13px] text-foreground leading-relaxed">
                {result.voiceTranscript}
              </p>
            </div>
          )}

          {result.voiceTranslatedSummary && (
            <div className="space-y-1 border-t border-border-subtle pt-2">
              <p className="text-[11px] font-medium text-text-muted">
                English operational summary
              </p>
              <p className="text-[13px] text-text-secondary leading-relaxed">
                {result.voiceTranslatedSummary}
              </p>
            </div>
          )}

          {result.voiceOdiaSummary && (
            <div className="space-y-1 border-t border-border-subtle pt-2">
              <p className="text-[11px] font-medium text-text-muted">
                Odia summary (ଓଡ଼ିଆ ସାରାଂଶ)
              </p>
              <p className="text-[13px] text-text-secondary leading-relaxed">
                {result.voiceOdiaSummary}
              </p>
            </div>
          )}

          {result.imageAssessmentSummary && (
            <div className="space-y-1 border-t border-border-subtle pt-2">
              <p className="text-[11px] font-medium text-text-muted">
                Photo evidence note
              </p>
              <p className="text-[13px] text-text-secondary leading-relaxed">
                {result.imageAssessmentSummary}
              </p>
            </div>
          )}
        </div>
      )}

      {isDemo && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#EAD7B1] bg-[#FBF7EE] p-3.5 text-[12px] text-[#7D5112] leading-relaxed">
          <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{messages.reportForm.confirmation.demoAuthoritiesNote}</span>
        </div>
      )}

      <p className="text-[12px] text-text-secondary leading-relaxed">
        {messages.reportForm.confirmation.emergencyDisclaimer}
      </p>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Link
          href="/citizen/my-reports"
          className="gs-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium"
        >
          <ClipboardList className="h-4 w-4" aria-hidden="true" />
          <span>{messages.reportForm.confirmation.viewReportsButton}</span>
        </Link>

        <Link
          href="/citizen/dashboard"
          className="gs-btn-secondary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium"
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          <span>
            {messages.reportForm.confirmation.returnDashboardButton}
          </span>
        </Link>
      </div>
    </SurfaceCard>
  );
}
