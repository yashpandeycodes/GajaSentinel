"use client";

import { useState } from "react";
import {
  AlertCircle,
  BrainCircuit,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  Sparkles,
} from "lucide-react";
import { EVIDENCE_ASSESSMENT_STATUS_CONFIG } from "@/config/officer-statuses";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { formatShortTimestamp } from "@/lib/operations/lifecycle";
import type {
  EvidenceAssessment,
  OfficerVerificationStatus,
} from "@/types";
import { OfficerVerificationBadge } from "./incident-badges";

interface EvidenceAssessmentPanelProps {
  assessment: EvidenceAssessment;
  incidentVerificationStatus: OfficerVerificationStatus;
  isDemo: boolean;
  onRequestDemoPreview: () => Promise<{ ok: boolean; errorMessage?: string }>;
}

export function EvidenceAssessmentPanel({
  assessment,
  incidentVerificationStatus,
  isDemo,
  onRequestDemoPreview,
}: EvidenceAssessmentPanelProps) {
  const [requesting, setRequesting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const statusCfg = EVIDENCE_ASSESSMENT_STATUS_CONFIG[assessment.status];

  const handlePreview = async () => {
    setActionError(null);
    setRequesting(true);
    try {
      const res = await onRequestDemoPreview();
      if (!res.ok) {
        setActionError(
          res.errorMessage ?? "Unable to request AI evidence assessment.",
        );
      }
    } finally {
      setRequesting(false);
    }
  };

  return (
    <SurfaceCard elevation="raised" padding="md" className="space-y-4">
      <SectionHeader
        title="AI Evidence Assessment"
        subtitle="Gemini multimodal analysis support interface"
        action={
          <StatusBadge tone={statusCfg.tone}>{statusCfg.label}</StatusBadge>
        }
      />

      {/* Explicit Separation of Information Sources */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 rounded-xl border border-border bg-surface-secondary/60 p-3 text-[12px]">
        <div>
          <p className="text-[11px] font-medium text-text-muted">
            Citizen-reported
          </p>
          <p className="mt-0.5 font-medium text-foreground">
            Primary submission text & media
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-text-muted">AI-inferred</p>
          <p className="mt-0.5 font-medium text-foreground">
            {assessment.status === "COMPLETED"
              ? assessment.isDemo
                ? "Advisory cues available (demo)"
                : "Gemini advisory cues available"
              : statusCfg.label}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-text-muted">
            Officer-verified
          </p>
          <div className="mt-0.5">
            <OfficerVerificationBadge status={incidentVerificationStatus} />
          </div>
        </div>
      </div>

      {actionError && (
        <p role="alert" className="text-[12px] font-medium text-danger">
          {actionError}
        </p>
      )}

      {/* State-specific Panels */}
      {(assessment.status === "NOT_REQUESTED" ||
        assessment.status === "QUEUED" ||
        assessment.status === "PROCESSING") && (
        <div className="gs-surface-soft rounded-xl p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            {assessment.status === "PROCESSING" ? (
              <Loader2
                className="h-4 w-4 animate-spin text-info shrink-0 mt-0.5"
                aria-hidden="true"
              />
            ) : (
              <Clock
                className="h-4 w-4 text-text-secondary shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )}
            <div className="space-y-1">
              <p className="text-[13px] font-medium text-foreground">
                {assessment.status === "NOT_REQUESTED"
                  ? "Evidence assessment not yet requested"
                  : assessment.status === "QUEUED"
                    ? "Assessment queued for worker processing"
                    : "Evidence analysis currently in progress"}
              </p>
              <p className="text-[12px] text-text-secondary leading-relaxed">
                {assessment.limitations[0] ??
                  "Officers may review submitted citizen evidence and complete verification directly without waiting for automated screening."}
              </p>
            </div>
          </div>

          {assessment.status === "NOT_REQUESTED" && (
            <button
              type="button"
              disabled={requesting}
              onClick={handlePreview}
              className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-medium disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>
                {requesting
                  ? isDemo
                    ? "Generating preview..."
                    : "Evaluating via AI Commander..."
                  : isDemo
                    ? "Preview sample AI assessment (demo)"
                    : "Request Gemini Commander Evaluation"}
              </span>
            </button>
          )}
        </div>
      )}

      {assessment.status === "FAILED" && (
        <div className="rounded-xl border border-[#ECCACA] bg-[#FBF3F3] p-4 space-y-2.5">
          <div className="flex items-start gap-2.5 text-danger">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-[13px] font-semibold">
                Automated evidence assessment unavailable
              </p>
              <p className="mt-0.5 text-[12px] text-foreground/85">
                {assessment.errorReason ??
                  "The assessment pipeline returned an error. Proceed with manual officer evidence review."}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={requesting}
            onClick={handlePreview}
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>
              {requesting
                ? "Retrying..."
                : isDemo
                  ? "Simulate retry preview (demo)"
                  : "Retry Gemini Commander Evaluation"}
            </span>
          </button>
        </div>
      )}

      {(assessment.status === "COMPLETED" ||
        assessment.status === "INSUFFICIENT_EVIDENCE") && (
        <div className="space-y-3.5">
          <div className="gs-surface-soft rounded-xl p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              {assessment.status === "COMPLETED" ? (
                <BrainCircuit
                  className="h-4 w-4 text-primary shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : (
                <HelpCircle
                  className="h-4 w-4 text-warning shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              )}
              <div className="space-y-1 flex-1">
                <p className="text-[13px] font-medium text-foreground leading-relaxed">
                  {assessment.summary}
                </p>
                {assessment.assessedAtIso && (
                  <p className="font-mono text-[11px] text-text-muted gs-tabular">
                    Assessment timestamp:{" "}
                    {formatShortTimestamp(assessment.assessedAtIso)}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 border-t border-border pt-3 text-[12px]">
              <div>
                <p className="text-[11px] text-text-muted">
                  Possible species cue
                </p>
                <p className="mt-0.5 font-medium text-foreground">
                  {assessment.possibleSpecies ?? "Not established"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-text-muted">Count assessment</p>
                <p className="mt-0.5 font-medium text-foreground">
                  {assessment.estimatedCountLabel ?? "Unsupported by media"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-text-muted">Evidence quality</p>
                <p className="mt-0.5 font-medium text-foreground">
                  {assessment.evidenceQuality
                    ? assessment.evidenceQuality.replaceAll("_", " ")
                    : "Unassessed"}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-[12px]">
            {assessment.contextualObservations.length > 0 && (
              <div className="rounded-xl border border-border bg-surface p-3.5">
                <p className="font-semibold text-foreground">
                  Contextual observations
                </p>
                <ul className="mt-1.5 list-disc pl-4 space-y-1 text-text-secondary">
                  {assessment.contextualObservations.map((obs) => (
                    <li key={obs}>{obs}</li>
                  ))}
                </ul>
              </div>
            )}

            {(assessment.limitations.length > 0 ||
              assessment.uncertainties.length > 0) && (
              <div className="rounded-xl border border-border bg-surface p-3.5">
                <p className="font-semibold text-foreground">
                  Evidence limitations & uncertainties
                </p>
                <ul className="mt-1.5 list-disc pl-4 space-y-1 text-text-secondary">
                  {[...assessment.limitations, ...assessment.uncertainties].map(
                    (item) => (
                      <li key={item}>{item}</li>
                    ),
                  )}
                </ul>
              </div>
            )}
          </div>

          {assessment.suggestedVerificationSteps.length > 0 && (
            <div className="rounded-xl border border-border bg-surface-secondary/50 p-3.5 text-[12px]">
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <CheckCircle2
                  className="h-3.5 w-3.5 text-primary"
                  aria-hidden="true"
                />
                Suggested verification considerations
              </p>
              <ul className="mt-1.5 list-disc pl-5 space-y-1 text-text-secondary">
                {assessment.suggestedVerificationSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Mandatory Human-in-the-Loop Governance Notice */}
      <p className="text-[11px] text-text-muted border-t border-border-subtle pt-2.5 leading-relaxed">
        AI evidence assessments support human judgement and do not independently
        verify an incident or dispatch field responders.
      </p>
    </SurfaceCard>
  );
}
