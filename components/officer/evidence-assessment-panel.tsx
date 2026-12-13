"use client";

import { useContext, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  HelpCircle,
  Loader2,
  Sparkles,
} from "lucide-react";
import { EVIDENCE_ASSESSMENT_STATUS_CONFIG } from "@/config/officer-statuses";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { formatShortTimestamp } from "@/lib/operations/lifecycle";
import { OperationsContext } from "@/providers/operations-provider";
import type {
  EvidenceAssessment,
  OfficerVerificationStatus,
} from "@/types";
import { OfficerVerificationBadge } from "./incident-badges";

interface EvidenceAssessmentPanelProps {
  assessment: EvidenceAssessment;
  incidentVerificationStatus: OfficerVerificationStatus;
  isDemo: boolean;
  incidentId?: string;
  reportId?: string;
  onRequestDemoPreview: () => Promise<{ ok: boolean; errorMessage?: string }>;
}

const CONFIDENCE_DIMENSIONS: ReadonlyArray<{
  key: keyof NonNullable<EvidenceAssessment["confidenceBreakdown"]>;
  label: string;
  description: string;
}> = [
  {
    key: "imageEvidence",
    label: "Image Evidence",
    description: "Visual clarity & elephant indicators in photo",
  },
  {
    key: "voiceInterpretation",
    label: "Voice Interpretation",
    description: "Speech clarity & transcription match",
  },
  {
    key: "locationAccuracy",
    label: "Location Accuracy",
    description: "GPS precision & corridor alignment",
  },
  {
    key: "reportConsistency",
    label: "Report Consistency",
    description: "Alignment between text, count, and media",
  },
  {
    key: "incidentCorrelation",
    label: "Incident Correlation",
    description: "Spatial-temporal match with nearby sightings",
  },
];

function toConfidencePercent(value: number | undefined): number | null {
  if (typeof value !== "number" || Number.isNaN(value)) return null;
  const pct = value <= 1 ? value * 100 : value;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function EvidenceAssessmentPanel({
  assessment,
  incidentVerificationStatus,
  isDemo,
  incidentId,
  reportId,
  onRequestDemoPreview,
}: EvidenceAssessmentPanelProps) {
  const params = useParams<{ id?: string }>();
  const opsCtx = useContext(OperationsContext);

  const [requesting, setRequesting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideSpecies, setOverrideSpecies] = useState(
    assessment.possibleSpecies ?? "",
  );
  const [overrideCount, setOverrideCount] = useState("");
  const [duplicateOverride, setDuplicateOverride] = useState<
    "" | "CONFIRMED_DUPLICATE" | "NOT_DUPLICATE"
  >("");
  const [officerComment, setOfficerComment] = useState("");
  const [savingOverride, setSavingOverride] = useState(false);
  const [overrideFeedback, setOverrideFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const statusCfg = EVIDENCE_ASSESSMENT_STATUS_CONFIG[assessment.status];

  const resolvedIncidentId =
    incidentId ?? (typeof params?.id === "string" ? params.id : undefined);
  const matchedIncident = resolvedIncidentId
    ? opsCtx?.getIncidentByIdOrCode(resolvedIncidentId)
    : undefined;
  const resolvedReportId =
    reportId ??
    matchedIncident?.primaryReportId ??
    matchedIncident?.associatedReportIds[0] ??
    matchedIncident?.id ??
    resolvedIncidentId;

  const hasConfidenceDisplay =
    Boolean(assessment.confidenceBreakdown) ||
    assessment.confidence !== undefined;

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

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOverrideFeedback(null);
    const trimmedComment = officerComment.trim();
    if (trimmedComment.length < 2) {
      setOverrideFeedback({
        tone: "error",
        text: "Please enter an officer comment explaining the override.",
      });
      return;
    }

    const parsedCount =
      overrideCount.trim() !== "" ? Number(overrideCount.trim()) : undefined;
    if (
      parsedCount !== undefined &&
      (!Number.isInteger(parsedCount) || parsedCount < 0 || parsedCount > 500)
    ) {
      setOverrideFeedback({
        tone: "error",
        text: "Elephant count override must be a whole number between 0 and 500.",
      });
      return;
    }

    if (isDemo) {
      setOverrideFeedback({
        tone: "success",
        text: "Demo mode: AI interpretation override recorded locally. Officer verification controls remain mandatory.",
      });
      return;
    }

    if (!resolvedReportId) {
      setOverrideFeedback({
        tone: "error",
        text: "No report identifier found for this incident to attach an override.",
      });
      return;
    }

    setSavingOverride(true);
    try {
      const res = await fetch("/api/v1/ai/overrides", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId: resolvedReportId,
          ...(matchedIncident?.id ?? resolvedIncidentId
            ? { incidentId: matchedIncident?.id ?? resolvedIncidentId }
            : {}),
          ...(overrideSpecies.trim()
            ? { species: overrideSpecies.trim() }
            : {}),
          ...(parsedCount !== undefined ? { elephantCount: parsedCount } : {}),
          ...(duplicateOverride ? { duplicateOverride } : {}),
          officerComment: trimmedComment,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;

      if (!res.ok || !data?.success) {
        setOverrideFeedback({
          tone: "error",
          text: data?.message ?? "Failed to record AI interpretation override.",
        });
        return;
      }

      setOverrideFeedback({
        tone: "success",
        text: "Officer AI override saved and audited. Use Verification Controls to finalize incident status.",
      });
      setOfficerComment("");
      if (opsCtx?.refreshWorkspace) {
        await opsCtx.refreshWorkspace();
      }
    } catch {
      setOverrideFeedback({
        tone: "error",
        text: "Network error while saving AI interpretation override.",
      });
    } finally {
      setSavingOverride(false);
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
            Primary submission text &amp; media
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
                  Evidence limitations &amp; uncertainties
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

      {/* 5 Separate Confidence Indicators */}
      {hasConfidenceDisplay && (
        <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[12px] font-semibold text-foreground">
                Unmerged AI Confidence Signals (Advisory Breakdown)
              </p>
              <p className="text-[11px] text-text-muted">
                Each signal reflects its specific evidence modality independently rather than a single opaque score.
              </p>
            </div>
            {assessment.confidence !== undefined && (
              <span className="rounded-lg border border-border bg-surface-secondary px-2 py-0.5 font-mono text-[11px] text-foreground gs-tabular">
                Modality baseline: {toConfidencePercent(assessment.confidence)}%
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {CONFIDENCE_DIMENSIONS.map((dim) => {
              const rawVal = assessment.confidenceBreakdown?.[dim.key];
              const pct = toConfidencePercent(rawVal);
              return (
                <div
                  key={dim.key}
                  className="gs-surface-soft rounded-xl p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-foreground">
                      {dim.label}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-primary gs-tabular">
                      {pct !== null ? `${pct}%` : "Not assessed"}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-border-subtle">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${pct ?? 0}%` }}
                    />
                  </div>
                  <p className="text-[10.5px] text-text-muted">
                    {dim.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Officer Review / Override AI Interpretation */}
      <div className="rounded-xl border border-border bg-surface-secondary/40 p-3 space-y-3">
        <button
          type="button"
          onClick={() => setOverrideOpen((prev) => !prev)}
          aria-expanded={overrideOpen}
          className="flex w-full items-center justify-between gap-2 text-left text-[12px] font-semibold text-foreground"
        >
          <span className="inline-flex items-center gap-1.5">
            <Edit3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Review / Override AI Interpretation</span>
          </span>
          {overrideOpen ? (
            <ChevronUp className="h-4 w-4 text-text-muted" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-text-muted" aria-hidden="true" />
          )}
        </button>

        {overrideOpen && (
          <form
            onSubmit={(e) => void handleOverrideSubmit(e)}
            className="space-y-3 border-t border-border-subtle pt-3"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-[11px] text-text-secondary">
                Species / classification override
                <input
                  type="text"
                  value={overrideSpecies}
                  onChange={(e) => setOverrideSpecies(e.target.value)}
                  placeholder="e.g. Asian Elephant or False Positive"
                  className="gs-surface-recessed mt-1 h-8 w-full rounded-lg px-2.5 text-[12px] text-foreground"
                />
              </label>

              <label className="text-[11px] text-text-secondary">
                Elephant count override
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={overrideCount}
                  onChange={(e) => setOverrideCount(e.target.value)}
                  placeholder="Optional integer"
                  className="gs-surface-recessed mt-1 h-8 w-full rounded-lg px-2.5 text-[12px] text-foreground"
                />
              </label>

              <label className="text-[11px] text-text-secondary">
                Duplicate screening override
                <select
                  value={duplicateOverride}
                  onChange={(e) =>
                    setDuplicateOverride(
                      e.target.value as
                        | ""
                        | "CONFIRMED_DUPLICATE"
                        | "NOT_DUPLICATE",
                    )
                  }
                  className="gs-surface-recessed mt-1 h-8 w-full rounded-lg px-2 text-[12px] text-foreground"
                >
                  <option value="">No change</option>
                  <option value="CONFIRMED_DUPLICATE">Confirmed Duplicate</option>
                  <option value="NOT_DUPLICATE">Not Duplicate</option>
                </select>
              </label>
            </div>

            <label className="block text-[11px] text-text-secondary">
              Officer override note / rationale (required)
              <textarea
                required
                minLength={2}
                rows={2}
                value={officerComment}
                onChange={(e) => setOfficerComment(e.target.value)}
                placeholder="Explain why the AI species, count, or duplicate assessment is being adjusted..."
                className="gs-surface-recessed mt-1 w-full rounded-lg px-2.5 py-1.5 text-[12px] text-foreground"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="submit"
                disabled={savingOverride}
                className="gs-btn-primary inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium disabled:opacity-60"
              >
                <span>
                  {savingOverride ? "Saving override..." : "Record Officer Override"}
                </span>
              </button>

              {overrideFeedback && (
                <p
                  role="status"
                  className={`text-[12px] font-medium ${
                    overrideFeedback.tone === "success"
                      ? "text-success"
                      : "text-danger"
                  }`}
                >
                  {overrideFeedback.text}
                </p>
              )}
            </div>
          </form>
        )}
      </div>

      {/* Mandatory Human-in-the-Loop Governance Notice */}
      <p className="text-[11px] text-text-muted border-t border-border-subtle pt-2.5 leading-relaxed">
        AI evidence assessments support human judgement and do not independently
        verify an incident or dispatch field responders.
      </p>
    </SurfaceCard>
  );
}
