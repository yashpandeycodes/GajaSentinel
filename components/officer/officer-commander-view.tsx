"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BrainCircuit,
  Home,
  Info,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { ActionConfirmationDialog } from "@/components/officer/action-confirmation-dialog";
import { ResponderAssignmentModal } from "@/components/officer/responder-assignment-modal";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import type { SemanticTone } from "@/config/tokens";
import { useAuth } from "@/hooks/use-auth";
import { useOperations } from "@/hooks/use-operations";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  CommanderRecommendation,
  CommunityAlertDraft,
  PatrolAssignmentProposal,
  ReviewStatus,
} from "@/lib/commander/schemas/recommendations";
import { formatShortTimestamp } from "@/lib/operations/lifecycle";
import { useRealtime } from "@/providers/realtime-provider";
import type { Incident } from "@/types";

function parseCoordsLabel(
  label?: string,
): { lat: number; lng: number } | null {
  if (!label) return null;
  const nums = label.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return null;
  const lat = Number(nums[0]);
  const lng = Number(nums[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function priorityTone(priority: string): SemanticTone {
  switch (priority) {
    case "CRITICAL":
      return "critical";
    case "HIGH":
      return "warning";
    case "MODERATE":
    case "MEDIUM":
      return "olive";
    case "LOW":
      return "success";
    default:
      return "neutral";
  }
}

function reviewTone(status: ReviewStatus): SemanticTone {
  switch (status) {
    case "APPROVED":
      return "success";
    case "REJECTED":
      return "critical";
    case "SUPERSEDED":
      return "neutral";
    case "PENDING_REVIEW":
    default:
      return "warning";
  }
}

function mapPriorityToCommander(
  priority: Incident["priority"],
): "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" {
  switch (priority) {
    case "CRITICAL":
      return "CRITICAL";
    case "HIGH":
      return "HIGH";
    case "MODERATE":
      return "MEDIUM";
    default:
      return "LOW";
  }
}

function mapAlertSeverity(
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
): "advisory" | "warning" | "urgent" {
  if (severity === "CRITICAL") return "urgent";
  if (severity === "HIGH") return "warning";
  return "advisory";
}

function buildDemoCommanderPreview(incident: Incident): CommanderRecommendation {
  const firstSettlement = incident.settlementExposures[0];
  const villageName =
    firstSettlement?.settlementName ?? incident.generalLocation;

  return {
    recommendationId: `demo-rec-${incident.code.toLowerCase()}-${Date.now()}`,
    incidentId: incident.id,
    triggeredByEventId: `demo-evt-${incident.id}`,
    situationSummary: `Demonstration advisory for ${incident.code} (${incident.generalLocation}): Officer verification confirms priority watch with ${firstSettlement ? `${firstSettlement.settlementName} within provisional perimeter` : "adjacent fringe settlements requiring precautionary patrol"}.`,
    priority: mapPriorityToCommander(incident.priority),
    reviewStatus: "PENDING_REVIEW",
    affectedSettlements: incident.settlementExposures.map((exp, index) => ({
      villageId: exp.settlementName || `settlement-${index + 1}`,
      name: exp.settlementName,
      exposureLevel:
        incident.priority === "CRITICAL"
          ? "CRITICAL"
          : incident.priority === "HIGH"
            ? "HIGH"
            : "MEDIUM",
      exposureNotes: `${exp.estimatedProximityLabel} — ${exp.exposureAssessment}`,
    })),
    recommendedActions: [
      {
        actionId: "demo-act-1",
        actionType: "DISPATCH_PATROL",
        description: `Position an available rapid response unit along ${incident.generalLocation} fringe road to prevent crop-edge conflict.`,
        requiresOfficerApproval: true,
      },
      {
        actionId: "demo-act-2",
        actionType: "ISSUE_COMMUNITY_ALERT",
        description: `Issue public-safe dusk caution to ${villageName} without disclosing raw animal coordinates.`,
        requiresOfficerApproval: true,
      },
    ],
    responseOptions: [
      {
        optionId: "demo-opt-1",
        title: "Perimeter containment & dusk village advisory",
        description:
          "Deploy nearest available patrol unit to monitor fringe track while preparing an officer-approved community caution.",
        tradeoffs: [
          "Commits one available divisional patrol unit to stationary fringe watch.",
          "Advisory broadcast omits GPS location to prevent crowd gathering.",
        ],
        patrolProposals: [
          {
            proposalId: "demo-prop-1",
            teamId: "resp-01",
            callSign: "R-01",
            objective: `Monitor ${incident.generalLocation} boundary corridor and guide herd safely toward reserve interior.`,
            rationale:
              "Sample proposal based on currently unallocated patrol readiness in adjacent corridor.",
            requiresOfficerApproval: true,
          },
        ],
        alertDrafts: [
          {
            draftId: "demo-draft-1",
            targetVillageIds: [villageName],
            severity:
              incident.priority === "CRITICAL" ? "CRITICAL" : "HIGH",
            headline: `Elephant movement precaution near ${villageName}`,
            messageBody: `Sample advisory draft: Wildlife movement noted near ${incident.districtOrArea} fringe paths. Stay indoors after dusk and avoid forest edge tracks.`,
            safetyInstructions: [
              "Do not approach, flash lights, or gather near reserve fringe paths.",
              "Keep livestock secured near homestead lighting.",
            ],
            requiresOfficerApproval: true,
          },
        ],
        isRecommendedOption: true,
      },
    ],
    reasoning:
      "Generated locally in Demo Mode using Member 4's CommanderRecommendation contract. Connect GEMINI_API_KEY and PostgreSQL for live tool-grounded Gemini evaluation.",
    evidenceReferences: [
      {
        sourceType: "INCIDENT",
        referenceId: incident.code,
        summary: incident.summary,
      },
    ],
    createdAt: new Date().toISOString(),
  };
}

export function OfficerCommanderView() {
  const { session } = useAuth();
  const {
    incidents,
    responders,
    isDemoData,
    refreshWorkspace,
    assignResponder,
  } = useOperations();
  const realtime = useRealtime();

  const [recommendations, setRecommendations] = useState<
    CommanderRecommendation[]
  >([]);
  const [decisionOverrides, setDecisionOverrides] = useState<
    Record<string, { status: ReviewStatus; note?: string }>
  >({});
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: SemanticTone;
    text: string;
  } | null>(null);

  // Dialog states for officer-approved dispatch, alert publish, and review decision
  const [dispatchTarget, setDispatchTarget] = useState<{
    incidentId: string;
    incidentCode: string;
    incidentLocation: string;
    currentlyAssignedId?: string;
    defaultInstructions: string;
    candidateLabel?: string;
  } | null>(null);

  const [pendingAlertPublish, setPendingAlertPublish] = useState<{
    incidentId: string;
    draft: CommunityAlertDraft;
  } | null>(null);

  const [pendingDecision, setPendingDecision] = useState<{
    recommendationId: string;
    decision: "APPROVED" | "REJECTED";
  } | null>(null);

  const realIncidents = useMemo(
    () => incidents.filter((i) => !i.id.startsWith("report:")),
    [incidents],
  );

  const targetIncident = useMemo(
    () =>
      realIncidents.find((i) => i.id === selectedIncidentId) ??
      realIncidents[0] ??
      null,
    [realIncidents, selectedIncidentId],
  );

  const targetIncidentId = targetIncident?.id ?? null;

  const fetchRecommendationsList = useCallback(
    async (incidentId: string | null) => {
      if (!incidentId || isDemoData) {
        return [] as CommanderRecommendation[];
      }
      const res = await fetch(
        `${API_ENDPOINTS.commander.recommendations}?incidentId=${encodeURIComponent(incidentId)}`,
        {
          credentials: "include",
          cache: "no-store",
        },
      );
      if (!res.ok) return [] as CommanderRecommendation[];
      const data = (await res.json()) as {
        recommendations?: CommanderRecommendation[];
      };
      return Array.isArray(data.recommendations) ? data.recommendations : [];
    },
    [isDemoData],
  );

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchRecommendationsList(targetIncidentId);
      setRecommendations((prev) =>
        isDemoData
          ? prev.filter((item) => item.incidentId === targetIncidentId)
          : items,
      );
    } finally {
      setLoading(false);
    }
  }, [fetchRecommendationsList, isDemoData, targetIncidentId]);

  useEffect(() => {
    let active = true;
    void fetchRecommendationsList(targetIncidentId).then((items) => {
      if (!active) return;
      if (!isDemoData) {
        setRecommendations(items);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchRecommendationsList, isDemoData, targetIncidentId]);

  const handleEvaluateIncident = async () => {
    if (!targetIncident || !session) {
      setStatusMessage({
        tone: "warning",
        text: "Select a verified incident first (verify any pending sighting if needed).",
      });
      return;
    }

    if (isDemoData) {
      const preview = buildDemoCommanderPreview(targetIncident);
      setRecommendations((prev) => [preview, ...prev]);
      setStatusMessage({
        tone: "info",
        text: "Demo Advisory Preview generated locally. Live Gemini tool execution requires a configured backend session.",
      });
      return;
    }

    setEvaluating(true);
    setStatusMessage(null);
    try {
      const res = await fetch(API_ENDPOINTS.commander.evaluate, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          eventId: `evt-${targetIncident.id}-${Date.now()}`,
          eventType: "SIGHTING_VERIFIED",
          timestamp: new Date().toISOString(),
          incidentId: targetIncident.id,
          payload: {
            sightingId:
              targetIncident.associatedReportIds[0] ?? targetIncident.id,
            verifiedByOfficerId: session.user.id,
            location: parseCoordsLabel(targetIncident.coordinatesLabel) ?? {
              lat: 20.9517,
              lng: 85.0985,
            },
            notes: targetIncident.summary,
          },
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        status?: string;
        reason?: string;
        error?: { code?: string; message?: string };
        code?: string;
        message?: string;
        recommendation?: CommanderRecommendation;
      } | null;

      const errCode = data?.error?.code ?? data?.code;
      const errMessage = data?.error?.message ?? data?.message;

      if (!res.ok) {
        setStatusMessage({
          tone: errCode === "GEMINI_NOT_CONFIGURED" ? "warning" : "critical",
          text:
            errCode === "GEMINI_NOT_CONFIGURED"
              ? "Gemini AI Commander requires GEMINI_API_KEY in server environment. Member 3 spatial reassessment signals remain active below."
              : errMessage ?? "Commander evaluation failed.",
        });
        return;
      }

      if (data?.status === "IGNORED") {
        setStatusMessage({
          tone: "info",
          text:
            data.reason ??
            "Commander skipped evaluation for this event state.",
        });
        return;
      }

      setStatusMessage({
        tone: "success",
        text: "AI Commander assessment generated (explicit officer approval required before acting).",
      });
      await Promise.all([loadRecommendations(), refreshWorkspace()]);
    } finally {
      setEvaluating(false);
    }
  };

  const openDispatchForProposal = (
    incidentId: string,
    proposal: PatrolAssignmentProposal,
  ) => {
    const matchedIncident =
      incidents.find((inc) => inc.id === incidentId) ?? targetIncident;
    if (!matchedIncident) return;

    if (matchedIncident.verificationStatus !== "VERIFIED") {
      setStatusMessage({
        tone: "warning",
        text: `Verify ${matchedIncident.code} in Incident Detail before dispatching a field responder.`,
      });
      return;
    }

    setDispatchTarget({
      incidentId: matchedIncident.id,
      incidentCode: matchedIncident.code,
      incidentLocation: matchedIncident.generalLocation,
      currentlyAssignedId: matchedIncident.assignedResponderId,
      defaultInstructions: proposal.objective,
      candidateLabel: `${proposal.callSign} (${proposal.rationale})`,
    });
  };

  const handleConfirmPublishAlert = async (note: string) => {
    if (!pendingAlertPublish) return;

    if (isDemoData) {
      setStatusMessage({
        tone: "warning",
        text: "Demo Mode: Community safety alerts are not transmitted externally without a connected backend.",
      });
      setPendingAlertPublish(null);
      return;
    }

    const { incidentId, draft } = pendingAlertPublish;
    const locality = draft.targetVillageIds.join(", ") || "Odisha Buffer Zone";
    const composedMessage = [
      draft.messageBody,
      ...draft.safetyInstructions,
      note ? `Officer note: ${note}` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const res = await fetch(API_ENDPOINTS.alerts.list, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        incidentId,
        title: draft.headline.slice(0, 160),
        message: composedMessage.slice(0, 1000),
        affectedLocality: locality.slice(0, 160),
        severity: mapAlertSeverity(draft.severity),
        guidanceSteps: draft.safetyInstructions.slice(0, 6),
        targetVillageIds: draft.targetVillageIds.slice(0, 20),
      }),
    });

    const data = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;

    if (!res.ok) {
      setStatusMessage({
        tone: "critical",
        text: data?.message ?? "Failed to publish approved village safety alert.",
      });
    } else {
      setStatusMessage({
        tone: "success",
        text: `Approved safety alert "${draft.headline}" published to community alerts.`,
      });
    }
    setPendingAlertPublish(null);
  };

  const visibleRecommendations = useMemo(
    () =>
      isDemoData
        ? recommendations.filter((r) => r.incidentId === targetIncidentId)
        : recommendations,
    [isDemoData, recommendations, targetIncidentId],
  );

  return (
    <div className="space-y-5">
      {/* Editorial Header */}
      <header className="flex flex-col gap-3 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Gemini AI Commander &amp; Human-Approved Response Planning
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            AI Commander Intelligence
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Review structured Gemini situation assessments, settlement exposure
            lists, patrol proposals, and community alert drafts with explicit
            Forest Officer approval controls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDemoData && (
            <SampleDataNotice label="Demo Mode · Local advisory preview" />
          )}
          <button
            type="button"
            onClick={() => void loadRecommendations()}
            className="gs-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh Briefs</span>
          </button>
        </div>
      </header>

      {/* Trigger Evaluation Panel */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Request Advisory Evaluation
            </h2>
          </div>

          {targetIncident && (
            <Link
              href={`/officer/incidents/${targetIncident.id}`}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
            >
              <span>Inspect {targetIncident.code} details</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="commander-target-incident"
              className="block text-[12px] font-medium text-text-secondary mb-1"
            >
              Target incident
            </label>
            <select
              id="commander-target-incident"
              value={targetIncident?.id ?? ""}
              onChange={(event) => setSelectedIncidentId(event.target.value)}
              className="gs-surface-recessed min-h-10 w-full rounded-xl px-3 py-2 text-[13px] leading-snug text-foreground"
            >
              {realIncidents.length === 0 ? (
                <option value="">No created incidents available yet</option>
              ) : (
                realIncidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.code} · {inc.title} ({inc.generalLocation} · {inc.priority})
                  </option>
                ))
              )}
            </select>
          </div>

          <button
            type="button"
            disabled={!targetIncident || evaluating}
            onClick={() => void handleEvaluateIncident()}
            className="gs-btn-primary inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-[13px] font-medium disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {evaluating
                ? "Evaluating..."
                : isDemoData
                  ? "Generate Demo Advisory Preview"
                  : "Run AI Commander Evaluation"}
            </span>
          </button>
        </div>

        {statusMessage && (
          <div
            role="status"
            className="gs-surface-soft rounded-xl px-3.5 py-2.5 text-[13px] flex flex-wrap items-center justify-between gap-2"
          >
            <span className="text-foreground">{statusMessage.text}</span>
            <StatusBadge tone={statusMessage.tone}>
              {statusMessage.tone}
            </StatusBadge>
          </div>
        )}

        <p className="flex items-start gap-2 text-[11px] text-text-muted">
          <Info className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            AI Commander is strictly advisory: it never verifies incidents,
            dispatches patrol units, or broadcasts village alerts automatically.
          </span>
        </p>
      </SurfaceCard>

      {/* Member 3 Real-Time Patrol Reassessment Signals (`ai:plan:revised`) */}
      {realtime.aiPlanEvents.length > 0 && (
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle
                className="h-4 w-4 text-warning"
                aria-hidden="true"
              />
              <h2 className="text-[15px] font-semibold text-foreground">
                Real-Time Patrol Reassessments
              </h2>
            </div>
            <StatusBadge tone="warning">Officer Approval Required</StatusBadge>
          </div>

          <div className="space-y-3">
            {realtime.aiPlanEvents.map((plan) => {
              const matchedIncident = incidents.find(
                (i) => i.id === plan.incidentId,
              );
              return (
                <div
                  key={plan.eventId}
                  className="rounded-xl border border-[#EAD7B1] bg-[#FBF7EE] p-3.5 space-y-2.5 text-[13px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {plan.triggerReason}
                    </span>
                    <span className="font-mono text-[11px] text-text-muted gs-tabular">
                      {new Date(plan.timestamp).toLocaleTimeString()}
                    </span>
                  </div>

                  <p className="text-[12px] text-text-secondary">
                    Incident:{" "}
                    <Link
                      href={`/officer/incidents/${plan.incidentId}`}
                      className="font-mono font-medium text-primary hover:underline"
                    >
                      {matchedIncident?.code ?? plan.incidentId}
                    </Link>{" "}
                    · Division: {plan.divisionId}
                  </p>

                  <div className="space-y-2">
                    {plan.recommendedCandidates.map((cand) => (
                      <div
                        key={cand.responderId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-2.5 text-[12px]"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-foreground">
                            {cand.teamName} · Score {cand.suitabilityScore} ·{" "}
                            {(cand.distanceMeters / 1000).toFixed(1)} km (~
                            {cand.estimatedTravelMinutes} min
                            {cand.isStraightLineApprox
                              ? ", straight-line approx"
                              : ""}
                            )
                          </p>
                          <p className="mt-0.5 text-text-secondary">
                            {cand.reasons.join("; ")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (!matchedIncident) {
                              setStatusMessage({
                                tone: "warning",
                                text: "Incident context is still syncing; open Incident Management to assign.",
                              });
                              return;
                            }
                            setDispatchTarget({
                              incidentId: matchedIncident.id,
                              incidentCode: matchedIncident.code,
                              incidentLocation: matchedIncident.generalLocation,
                              currentlyAssignedId:
                                matchedIncident.assignedResponderId,
                              defaultInstructions: `Dynamic reassessment dispatch (${plan.triggerReason}): proceed to ${matchedIncident.generalLocation}.`,
                              candidateLabel: cand.teamName,
                            });
                          }}
                          className="gs-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[12px] font-medium shrink-0"
                        >
                          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Dispatch candidate</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </SurfaceCard>
      )}

      {/* Member 4 Structured Commander Recommendations */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-foreground">
            Commander Recommendations ({visibleRecommendations.length})
          </h2>
          {targetIncident && (
            <span className="font-mono text-[12px] text-text-muted">
              Target: {targetIncident.code}
            </span>
          )}
        </div>

        {loading ? (
          <p className="text-[13px] text-text-secondary">
            Loading stored Commander recommendations...
          </p>
        ) : visibleRecommendations.length === 0 ? (
          <div className="gs-surface-soft rounded-xl p-5 text-center space-y-2">
            <p className="text-[14px] font-medium text-foreground">
              No Commander recommendations generated for this incident yet
            </p>
            <p className="text-[12px] text-text-secondary max-w-lg mx-auto">
              {isDemoData
                ? "Click 'Generate Demo Advisory Preview' above to inspect Member 4's structured response options, settlement exposure breakdown, and approval workflow."
                : "Click 'Run AI Commander Evaluation' above to evaluate the selected incident using Member 4's Gemini Commander service."}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {visibleRecommendations.map((rec) => {
              const effectiveReview =
                decisionOverrides[rec.recommendationId]?.status ??
                rec.reviewStatus;
              const decisionNote =
                decisionOverrides[rec.recommendationId]?.note;
              const matchedIncident =
                incidents.find((inc) => inc.id === rec.incidentId) ??
                targetIncident;

              return (
                <article
                  key={rec.recommendationId}
                  className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-4 shadow-floating"
                >
                  {/* Recommendation Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px] font-semibold text-primary">
                          {rec.recommendationId}
                        </span>
                        <StatusBadge tone={priorityTone(rec.priority)} showDot>
                          Priority: {rec.priority}
                        </StatusBadge>
                        <StatusBadge tone={reviewTone(effectiveReview)}>
                          {effectiveReview.replaceAll("_", " ")}
                        </StatusBadge>
                      </div>
                      <p className="text-[12px] text-text-muted font-mono gs-tabular">
                        Incident: {matchedIncident?.code ?? rec.incidentId} ·
                        Generated {formatShortTimestamp(rec.createdAt)}
                      </p>
                    </div>

                    {/* Officer Governance Buttons */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={effectiveReview === "APPROVED"}
                        onClick={() =>
                          setPendingDecision({
                            recommendationId: rec.recommendationId,
                            decision: "APPROVED",
                          })
                        }
                        className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium disabled:opacity-50"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Approve Plan</span>
                      </button>
                      <button
                        type="button"
                        disabled={effectiveReview === "REJECTED"}
                        onClick={() =>
                          setPendingDecision({
                            recommendationId: rec.recommendationId,
                            decision: "REJECTED",
                          })
                        }
                        className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium text-danger disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>

                  {/* Situation Summary & Reasoning */}
                  <div className="space-y-2">
                    <p className="text-[14px] font-medium text-foreground leading-relaxed">
                      {rec.situationSummary}
                    </p>
                    <p className="text-[12px] text-text-secondary leading-relaxed">
                      <strong>Reasoning:</strong> {rec.reasoning}
                    </p>
                    {decisionNote && (
                      <p className="rounded-lg border border-border bg-surface-secondary/70 px-3 py-2 text-[12px] text-foreground">
                        <strong>Officer decision note:</strong> {decisionNote}
                      </p>
                    )}
                  </div>

                  {/* Affected Settlements */}
                  {rec.affectedSettlements.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-[13px] font-semibold text-foreground flex items-center gap-1.5">
                        <Home className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        Affected Settlements ({rec.affectedSettlements.length})
                      </h3>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {rec.affectedSettlements.map((settlement) => (
                          <div
                            key={settlement.villageId}
                            className="gs-surface-soft rounded-xl p-3 text-[12px] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-foreground">
                                {settlement.name}
                              </span>
                              <StatusBadge
                                tone={priorityTone(settlement.exposureLevel)}
                              >
                                {settlement.exposureLevel}
                              </StatusBadge>
                            </div>
                            {settlement.distanceKm !== undefined && (
                              <p className="font-mono text-[11px] text-olive gs-tabular">
                                Est. proximity: {settlement.distanceKm.toFixed(1)} km
                              </p>
                            )}
                            {settlement.exposureNotes && (
                              <p className="text-text-secondary">
                                {settlement.exposureNotes}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Structured Response Options (Patrol Proposals & Alert Drafts) */}
                  {rec.responseOptions.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-[13px] font-semibold text-foreground">
                        Response Options Requiring Officer Approval
                      </h3>
                      <div className="space-y-3">
                        {rec.responseOptions.map((option) => (
                          <div
                            key={option.optionId}
                            className={`rounded-xl border p-3.5 space-y-3 ${
                              option.isRecommendedOption
                                ? "border-[#B7D0BC] bg-primary-soft/25"
                                : "border-border bg-surface-secondary/40"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[14px] font-semibold text-foreground">
                                {option.title}
                              </span>
                              {option.isRecommendedOption && (
                                <StatusBadge tone="success">
                                  Suggested Primary Option
                                </StatusBadge>
                              )}
                            </div>

                            <p className="text-[13px] text-text-secondary leading-relaxed">
                              {option.description}
                            </p>

                            {option.tradeoffs.length > 0 && (
                              <ul className="list-disc pl-5 text-[12px] text-text-secondary space-y-0.5">
                                {option.tradeoffs.map((t, i) => (
                                  <li key={i}>{t}</li>
                                ))}
                              </ul>
                            )}

                            {/* Patrol Proposals */}
                            {option.patrolProposals.length > 0 && (
                              <div className="space-y-2 border-t border-border-subtle pt-2.5">
                                <p className="text-[12px] font-semibold text-foreground">
                                  Patrol Assignment Proposals
                                </p>
                                {option.patrolProposals.map((prop) => (
                                  <div
                                    key={prop.proposalId}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-2.5 text-[12px]"
                                  >
                                    <div className="space-y-0.5 min-w-0">
                                      <p className="font-medium text-foreground">
                                        Unit {prop.callSign}
                                        {prop.estimatedEtaMinutes !== undefined
                                          ? ` · ~${prop.estimatedEtaMinutes} min ETA`
                                          : ""}
                                      </p>
                                      <p className="text-text-secondary">
                                        {prop.objective}
                                      </p>
                                      <p className="text-[11px] text-text-muted">
                                        {prop.rationale}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openDispatchForProposal(
                                          rec.incidentId,
                                          prop,
                                        )
                                      }
                                      className="gs-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium shrink-0"
                                    >
                                      <Radio
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Review &amp; Dispatch</span>
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Community Alert Drafts */}
                            {option.alertDrafts.length > 0 && (
                              <div className="space-y-2 border-t border-border-subtle pt-2.5">
                                <p className="text-[12px] font-semibold text-foreground">
                                  Community Safety Alert Drafts
                                </p>
                                {option.alertDrafts.map((draft) => (
                                  <div
                                    key={draft.draftId}
                                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-surface p-2.5 text-[12px]"
                                  >
                                    <div className="space-y-1 min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-foreground">
                                          {draft.headline}
                                        </span>
                                        <StatusBadge
                                          tone={priorityTone(draft.severity)}
                                        >
                                          {draft.severity}
                                        </StatusBadge>
                                      </div>
                                      <p className="text-text-secondary">
                                        {draft.messageBody}
                                      </p>
                                      <p className="text-[11px] text-text-muted">
                                        Target areas:{" "}
                                        {draft.targetVillageIds.join(", ")}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPendingAlertPublish({
                                          incidentId: rec.incidentId,
                                          draft,
                                        })
                                      }
                                      className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-primary shrink-0"
                                    >
                                      <Bell
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Approve &amp; Publish Alert</span>
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Evidence References */}
                  {rec.evidenceReferences.length > 0 && (
                    <div className="border-t border-border-subtle pt-3 text-[12px]">
                      <p className="font-medium text-text-secondary mb-1.5">
                        Grounded Evidence References
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {rec.evidenceReferences.map((ref, idx) => (
                          <span
                            key={`${ref.referenceId}-${idx}`}
                            title={ref.summary}
                            className="gs-surface-soft rounded-lg px-2.5 py-1 text-[11px] font-mono text-foreground"
                          >
                            {ref.sourceType}: {ref.referenceId}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </SurfaceCard>

      {/* Responder Dispatch Confirmation Modal */}
      {dispatchTarget && (
        <ResponderAssignmentModal
          open={Boolean(dispatchTarget)}
          incidentCode={dispatchTarget.incidentCode}
          incidentLocation={dispatchTarget.incidentLocation}
          currentlyAssignedId={dispatchTarget.currentlyAssignedId}
          initialInstructions={dispatchTarget.defaultInstructions}
          responders={responders}
          isDemo={isDemoData}
          onClose={() => setDispatchTarget(null)}
          onAssign={async ({ responderId, instructions }) => {
            const res = await assignResponder({
              incidentId: dispatchTarget.incidentId,
              responderId,
              instructions,
            });
            if (res.ok) {
              setStatusMessage({
                tone: "success",
                text: `Officer-approved patrol dispatch confirmed for ${dispatchTarget.incidentCode}.`,
              });
              return { ok: true };
            }
            return { ok: false, errorMessage: res.error.message };
          }}
        />
      )}

      {/* Alert Publish Confirmation Modal */}
      {pendingAlertPublish && (
        <ActionConfirmationDialog
          open={Boolean(pendingAlertPublish)}
          title="Approve & Publish Community Safety Alert"
          description={`Confirm publishing "${pendingAlertPublish.draft.headline}" to communities near ${pendingAlertPublish.draft.targetVillageIds.join(", ")}. Coordinates remain redacted.`}
          confirmLabel="Approve & Publish"
          isDemo={isDemoData}
          noteLabel="Optional officer guidance addendum"
          notePlaceholder="Optional local clarification..."
          onCancel={() => setPendingAlertPublish(null)}
          onConfirm={handleConfirmPublishAlert}
        />
      )}

      {/* Recommendation Review Decision Confirmation Modal */}
      {pendingDecision && (
        <ActionConfirmationDialog
          open={Boolean(pendingDecision)}
          title={
            pendingDecision.decision === "APPROVED"
              ? "Approve AI Commander Plan"
              : "Reject AI Commander Plan"
          }
          description={
            pendingDecision.decision === "APPROVED"
              ? "Record officer approval for this advisory recommendation in the active session before executing dispatches or alerts."
              : "Record why this AI Commander plan is rejected so human review rationale stays clear."
          }
          confirmLabel={
            pendingDecision.decision === "APPROVED"
              ? "Confirm Approval"
              : "Confirm Rejection"
          }
          confirmTone={
            pendingDecision.decision === "REJECTED" ? "danger" : "primary"
          }
          requireNote={pendingDecision.decision === "REJECTED"}
          noteLabel="Officer decision note"
          notePlaceholder="Document rationale for accepting or rejecting this plan..."
          isDemo={isDemoData}
          onCancel={() => setPendingDecision(null)}
          onConfirm={async (note) => {
            setDecisionOverrides((prev) => ({
              ...prev,
              [pendingDecision.recommendationId]: {
                status: pendingDecision.decision,
                note: note || undefined,
              },
            }));
            setStatusMessage({
              tone:
                pendingDecision.decision === "APPROVED" ? "success" : "info",
              text: `Recorded officer ${pendingDecision.decision.toLowerCase()} decision for recommendation ${pendingDecision.recommendationId} in session view.`,
            });
            setPendingDecision(null);
          }}
        />
      )}
    </div>
  );
}
