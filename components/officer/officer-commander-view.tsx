"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BrainCircuit,
  CheckCircle2,
  FileText,
  GitMerge,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { ActionConfirmationDialog } from "@/components/officer/action-confirmation-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useOperations } from "@/hooks/use-operations";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { useRealtime } from "@/providers/realtime-provider";

type ForestPlanDto = {
  planId: string;
  incidentId: string;
  divisionId: string;
  planVersion: number;
  supersedesPlanId?: string;
  supersededByPlanId?: string;
  triggerReason: string;
  modelName: string;
  approvalStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED" | "MODIFIED" | "SUPERSEDED";
  situationSummary: string;
  priority: string;
  confirmedFacts: string[];
  uncertainties: string[];
  unresolvedConcerns?: string[];
  resourceConstraints?: string[];
  suggestedOfficerActions?: string[];
  recommendedTeams: Array<{
    teamId: string;
    teamName?: string;
    reason: string;
    routeSummary?: string;
    estimatedEtaMinutes?: number;
    suitabilityScore?: number;
  }>;
  alternativeTeams?: Array<{
    teamId: string;
    teamName?: string;
    reason?: string;
  }>;
  communityAlertDraft?: {
    language: string;
    headline?: string;
    message: string;
    englishMessage?: string;
  };
  toolCallsUsed: number;
  requiresOfficerApproval: boolean;
  createdAt: string;
};

type BriefingDto = {
  briefingTitle: string;
  divisionId: string;
  overallThreatLevel: string;
  executiveBrief: string;
  hotspotSummaries: Array<{
    areaName: string;
    incidentIds: string[];
    riskLevel: string;
    summary: string;
  }>;
  patrolReadinessNotes: string;
  pendingHumanDecisions: string[];
  publicAdvisoryDrafts: Array<{
    draftId: string;
    headline: string;
    messageBody: string;
    severity: string;
  }>;
};

type IncidentSummaryDto = {
  summaryId: string;
  shortSummary: string;
  shortSummaryOdia?: string;
  detailedSummary: string;
  modelName: string;
  relatedReportCount: number;
  recommendedOfficerAttention: string[];
};

type AuditBundleDto = {
  operationAudits: Array<{
    auditId: string;
    requestId: string;
    operation: string;
    status: string;
    model: string;
    processingTime: number;
    success: boolean;
    errorCode?: string;
    outputSummary?: string;
    createdAt: string;
  }>;
  persistedAnalyses: Array<{
    id: string;
    reportId: string;
    modelName?: string | null;
    status: string;
    summary?: string | null;
    createdAt: string;
  }>;
  commanderAudits?: Array<{
    planId: string;
    incidentId: string;
    divisionId: string;
    planVersion: number;
    triggerReason: string;
    modelName: string;
    approvalStatus: string;
    updatedAt: string;
    officerDecisions?: Array<{
      decision: string;
      officerName?: string;
      notes?: string;
      rejectionReason?: string;
      decidedAt: string;
    }>;
  }>;
  geminiStatus?: {
    configured: boolean;
    defaultModel: string;
    planningModel: string;
    multimodalModel: string;
    fallbackPolicy: string;
  };
};

type TriggerReason =
  | "ROUTE_OBSTRUCTED"
  | "PATROL_STATUS_CHANGED"
  | "RISK_LEVEL_CHANGED"
  | "REGENERATION";

export function OfficerCommanderView() {
  const { incidents, refreshWorkspace } = useOperations();
  const realtime = useRealtime();

  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");
  const [triggerReason, setTriggerReason] =
    useState<TriggerReason>("ROUTE_OBSTRUCTED");
  const [obstructionNote, setObstructionNote] = useState("");
  const [plans, setPlans] = useState<ForestPlanDto[]>([]);
  const [briefing, setBriefing] = useState<{
    data: BriefingDto;
    fallbackUsed?: boolean;
    model?: string;
  } | null>(null);
  const [incidentSummary, setIncidentSummary] = useState<{
    data: IncidentSummaryDto;
    fallbackUsed?: boolean;
  } | null>(null);
  const [correlationNote, setCorrelationNote] = useState<string | null>(null);
  const [auditBundle, setAuditBundle] = useState<AuditBundleDto | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    tone: "success" | "warning" | "critical";
    text: string;
  } | null>(null);

  const realIncidents = incidents.filter((i) => !i.id.startsWith("report:"));
  const targetIncident =
    realIncidents.find((i) => i.id === selectedIncidentId) ??
    realIncidents[0] ??
    null;
  const targetIncidentId = targetIncident?.id ?? null;

  const fetchCommanderAndAuditState = useCallback(
    async (incidentId: string | null) => {
      const cmdUrl = incidentId
        ? `${API_ENDPOINTS.ai.commander}?divisionId=${encodeURIComponent("Odisha Forest Division")}&incidentId=${encodeURIComponent(incidentId)}`
        : `${API_ENDPOINTS.ai.commander}?divisionId=${encodeURIComponent("Odisha Forest Division")}`;
      const auditUrl = incidentId
        ? `${API_ENDPOINTS.ai.audit}?incidentId=${encodeURIComponent(incidentId)}&limit=20`
        : `${API_ENDPOINTS.ai.audit}?limit=20`;

      const [cmdRes, auditRes] = await Promise.all([
        fetch(cmdUrl, { credentials: "include", cache: "no-store" }),
        fetch(auditUrl, { credentials: "include", cache: "no-store" }),
      ]);

      const cmdJson = cmdRes.ok
        ? ((await cmdRes.json().catch(() => null)) as {
            data?: { planHistory?: ForestPlanDto[] };
          } | null)
        : null;
      const auditJson = auditRes.ok
        ? ((await auditRes.json().catch(() => null)) as {
            data?: AuditBundleDto;
          } | null)
        : null;

      return {
        planHistory: cmdJson?.data?.planHistory ?? [],
        auditBundle: auditJson?.data ?? null,
      };
    },
    [],
  );

  const refreshIntelligenceState = useCallback(
    async (incidentId: string | null) => {
      const result = await fetchCommanderAndAuditState(incidentId);
      setPlans(result.planHistory);
      if (result.auditBundle) {
        setAuditBundle(result.auditBundle);
      }
    },
    [fetchCommanderAndAuditState],
  );

  useEffect(() => {
    let active = true;
    void fetchCommanderAndAuditState(targetIncidentId).then((result) => {
      if (!active) return;
      setPlans(result.planHistory);
      if (result.auditBundle) {
        setAuditBundle(result.auditBundle);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchCommanderAndAuditState, targetIncidentId]);

  const handleEvaluateCommander = async () => {
    if (!targetIncident) {
      setStatusMessage({
        tone: "warning",
        text: "Verify or log a real incident first before invoking AI Commander.",
      });
      return;
    }

    setBusyAction("evaluate");
    setStatusMessage(null);
    try {
      const res = await fetch(API_ENDPOINTS.ai.commander, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          incidentId: targetIncident.id,
          divisionId: "Odisha Forest Division",
          triggerReason: "MANUAL_EVALUATION",
          ...(obstructionNote.trim()
            ? { officerGuidance: obstructionNote.trim() }
            : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        fallbackUsed?: boolean;
        fallbackReason?: string;
        data?: ForestPlanDto;
        error?: { message?: string };
      } | null;

      if (!res.ok || !json?.success) {
        setStatusMessage({
          tone: "critical",
          text: json?.error?.message ?? "AI Commander evaluation failed.",
        });
        return;
      }

      setStatusMessage({
        tone: json.fallbackUsed ? "warning" : "success",
        text: json.fallbackUsed
          ? `Commander plan generated using deterministic fallback (${json.fallbackReason}). Officer approval required.`
          : "AI Forest Commander plan generated with live Gemini tool calling. Officer approval required.",
      });
      await Promise.all([
        refreshIntelligenceState(targetIncident.id),
        refreshWorkspace(),
      ]);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDynamicReplan = async () => {
    if (!targetIncident) {
      setStatusMessage({
        tone: "warning",
        text: "Select an incident before triggering dynamic replanning.",
      });
      return;
    }

    setBusyAction("replan");
    setStatusMessage(null);
    try {
      const res = await fetch(API_ENDPOINTS.ai.commanderReplan, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          incidentId: targetIncident.id,
          divisionId: "Odisha Forest Division",
          triggerReason,
          ...(obstructionNote.trim()
            ? { obstructionNote: obstructionNote.trim() }
            : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        fallbackUsed?: boolean;
        fallbackReason?: string;
        error?: { message?: string };
      } | null;

      if (!res.ok || !json?.success) {
        setStatusMessage({
          tone: "critical",
          text: json?.error?.message ?? "Dynamic replanning failed.",
        });
        return;
      }

      setStatusMessage({
        tone: json.fallbackUsed ? "warning" : "success",
        text: json.fallbackUsed
          ? `Dynamic replan revised via deterministic fallback (${json.fallbackReason}) and broadcasted (ai:plan:revised).`
          : "Dynamic replan generated and broadcasted to division officers.",
      });
      await refreshIntelligenceState(targetIncident.id);
    } finally {
      setBusyAction(null);
    }
  };

  const [pendingDecisionDialog, setPendingDecisionDialog] = useState<{
    planId: string;
    decision: "APPROVED" | "REJECTED" | "MODIFIED";
  } | null>(null);

  const handlePlanDecision = async (
    planId: string,
    decision: "APPROVED" | "REJECTED" | "MODIFIED",
    commentText?: string,
  ) => {
    setBusyAction(`decision:${planId}`);
    try {
      const cleanComment = commentText?.trim();
      const res = await fetch(API_ENDPOINTS.ai.commanderDecision(planId), {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          decision === "REJECTED"
            ? {
                decision: "REJECTED",
                rejectionReason:
                  cleanComment || "Officer requested updated patrol allocation.",
              }
            : decision === "MODIFIED"
              ? {
                  decision: "MODIFIED",
                  notes:
                    cleanComment || "Officer modified operational response parameters.",
                }
              : {
                  decision: "APPROVED",
                  notes:
                    cleanComment || "Approved by Forest Officer from Intelligence console.",
                },
        ),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: { message?: string };
      } | null;
      if (!res.ok || !json?.success) {
        setStatusMessage({
          tone: "warning",
          text: json?.error?.message ?? "Unable to record officer decision.",
        });
        return;
      }
      setStatusMessage({
        tone: "success",
        text: `Plan ${planId} marked ${decision} and recorded in AI audit trail.`,
      });
      setPendingDecisionDialog(null);
      await refreshIntelligenceState(targetIncidentId);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateBriefing = async () => {
    setBusyAction("briefing");
    try {
      const res = await fetch(API_ENDPOINTS.ai.briefing, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ divisionId: "Odisha Forest Division" }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        fallbackUsed?: boolean;
        model?: string;
        data?: BriefingDto;
        error?: { message?: string };
      } | null;

      if (res.ok && json?.success && json.data) {
        setBriefing({
          data: json.data,
          fallbackUsed: json.fallbackUsed,
          model: json.model,
        });
        await refreshIntelligenceState(targetIncidentId);
      } else {
        setStatusMessage({
          tone: "warning",
          text: json?.error?.message ?? "Situation briefing generation failed.",
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleIncidentSummary = async () => {
    if (!targetIncident) return;
    setBusyAction("summary");
    try {
      const res = await fetch(
        API_ENDPOINTS.ai.incidentSummary(targetIncident.id),
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ triggerReason: "MANUAL_REGENERATION" }),
        },
      );
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        fallbackUsed?: boolean;
        data?: IncidentSummaryDto;
        error?: { message?: string };
      } | null;
      if (res.ok && json?.success && json.data) {
        setIncidentSummary({
          data: json.data,
          fallbackUsed: json.fallbackUsed,
        });
        await refreshIntelligenceState(targetIncident.id);
      } else {
        setStatusMessage({
          tone: "warning",
          text: json?.error?.message ?? "Incident summarization failed.",
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCorrelateAndScreen = async (mode: "correlate" | "duplicates") => {
    if (!targetIncident) return;
    setBusyAction(mode);
    try {
      const nums = targetIncident.coordinatesLabel?.match(/-?\d+(?:\.\d+)?/g);
      const lat = nums && nums.length >= 2 ? Number(nums[0]) : 20.9517;
      const lng = nums && nums.length >= 2 ? Number(nums[1]) : 85.0985;

      const candidates = realIncidents
        .filter((i) => i.id !== targetIncident.id)
        .slice(0, 8)
        .map((other) => {
          const cNums = other.coordinatesLabel?.match(/-?\d+(?:\.\d+)?/g);
          return {
            reportId: other.associatedReportIds[0] ?? other.id,
            incidentId: other.id,
            divisionId: "Odisha Forest Division",
            description: other.summary,
            latitude: cNums && cNums.length >= 2 ? Number(cNums[0]) : lat,
            longitude: cNums && cNums.length >= 2 ? Number(cNums[1]) : lng,
            observedAt: other.observedAtIso,
          };
        });

      const url =
        mode === "correlate"
          ? API_ENDPOINTS.ai.correlations
          : API_ENDPOINTS.ai.duplicates;

      const payload =
        mode === "correlate"
          ? {
              targetReport: {
                reportId:
                  targetIncident.associatedReportIds[0] ?? targetIncident.id,
                incidentId: targetIncident.id,
                divisionId: "Odisha Forest Division",
                description: targetIncident.summary,
                latitude: lat,
                longitude: lng,
                observedAt: targetIncident.observedAtIso,
              },
              candidateReports: candidates,
            }
          : {
              targetReport: {
                reportId:
                  targetIncident.associatedReportIds[0] ?? targetIncident.id,
                description: targetIncident.summary,
                latitude: lat,
                longitude: lng,
                observedAt: targetIncident.observedAtIso,
              },
              candidateReports: candidates,
            };

      const res = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: {
          summary?: string;
          explanation?: string;
          isLikelyDuplicate?: boolean;
          exactDuplicateDetected?: boolean;
          nearDuplicateDetected?: boolean;
          relatedReportIds?: string[];
        };
        error?: { message?: string };
      } | null;

      if (res.ok && json?.success && json.data) {
        setCorrelationNote(
          mode === "correlate"
            ? `Correlation: ${json.data.summary ?? "Screened"} (${json.data.relatedReportIds?.length ?? 0} linked candidate report(s))`
            : `Duplicate screening: ${
                json.data.exactDuplicateDetected ||
                json.data.nearDuplicateDetected ||
                json.data.isLikelyDuplicate
                  ? "Potential duplicate detected — review before merging."
                  : "No duplicate conflict detected."
              }`,
        );
        await refreshIntelligenceState(targetIncident.id);
      } else {
        setCorrelationNote(
          json?.error?.message ??
            `${mode} returned advisory error (check Gemini quota/connectivity).`,
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Operational Intelligence · Response Planning &amp; Briefings
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Intelligence &amp; AI Commander
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            How to use: 1) Select an incident, 2) Generate or update a response plan, 3) Review &amp; approve recommendations before dispatching patrol units or publishing village alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            tone={auditBundle?.geminiStatus?.configured ? "success" : "warning"}
          >
            {auditBundle?.geminiStatus?.configured
              ? "AI Advisor Active"
              : "Standard Rules Active"}
          </StatusBadge>
          <button
            type="button"
            onClick={() => void refreshIntelligenceState(targetIncidentId)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-foreground hover:bg-surface-secondary"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Sync Intelligence
          </button>
        </div>
      </header>

      {/* 1. Forest Commander & Dynamic Replanning */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex items-center gap-2">
          <BrainCircuit className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-foreground">
            AI Forest Commander &amp; Dynamic Replanning
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="text-[12px] text-text-secondary">
            Target incident
            <select
              value={targetIncident?.id ?? ""}
              onChange={(e) => setSelectedIncidentId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-[13px] text-foreground"
            >
              {realIncidents.length === 0 ? (
                <option value="">No created incidents available yet</option>
              ) : (
                realIncidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.title} · {inc.generalLocation} ({inc.priority})
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="text-[12px] text-text-secondary">
            Replan trigger reason
            <select
              value={triggerReason}
              onChange={(e) => setTriggerReason(e.target.value as TriggerReason)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-[13px] text-foreground"
            >
              <option value="ROUTE_OBSTRUCTED">Road Obstruction Reported</option>
              <option value="PATROL_STATUS_CHANGED">
                Responder Unavailable / Rejected
              </option>
              <option value="RISK_LEVEL_CHANGED">Risk Escalated / Movement</option>
              <option value="REGENERATION">Officer Manual Replan</option>
            </select>
          </label>

          <label className="text-[12px] text-text-secondary">
            Officer guidance / obstruction note (optional)
            <input
              type="text"
              placeholder="e.g. Fallen tree on Chandaka track"
              value={obstructionNote}
              onChange={(e) => setObstructionNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-[13px] text-foreground"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!targetIncident || busyAction !== null}
            onClick={() => void handleEvaluateCommander()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13px] font-medium text-white hover:bg-primary-hover disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {busyAction === "evaluate"
              ? "Running Commander..."
              : "Run Commander Evaluation"}
          </button>

          <button
            type="button"
            disabled={!targetIncident || busyAction !== null}
            onClick={() => void handleDynamicReplan()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground hover:bg-surface-secondary disabled:opacity-50"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
            {busyAction === "replan" ? "Replanning..." : "Trigger Dynamic Replan"}
          </button>

          <button
            type="button"
            disabled={!targetIncident || busyAction !== null}
            onClick={() => void handleIncidentSummary()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-medium text-foreground hover:bg-surface-secondary disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {busyAction === "summary" ? "Summarizing..." : "Bilingual Summary"}
          </button>

          <button
            type="button"
            disabled={!targetIncident || busyAction !== null}
            onClick={() => void handleCorrelateAndScreen("correlate")}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-medium text-foreground hover:bg-surface-secondary disabled:opacity-50"
          >
            <GitMerge className="h-3.5 w-3.5" aria-hidden="true" />
            Correlate Sightings
          </button>

          <button
            type="button"
            disabled={!targetIncident || busyAction !== null}
            onClick={() => void handleCorrelateAndScreen("duplicates")}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-medium text-foreground hover:bg-surface-secondary disabled:opacity-50"
          >
            Screen Duplicates
          </button>
        </div>

        {statusMessage ? (
          <div className="rounded-lg border border-border bg-surface-secondary/50 px-3 py-2 text-[13px] flex items-center justify-between gap-2">
            <span className="text-foreground">{statusMessage.text}</span>
            <StatusBadge tone={statusMessage.tone}>
              {statusMessage.tone}
            </StatusBadge>
          </div>
        ) : null}

        {correlationNote ? (
          <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2 text-[12px] text-foreground">
            {correlationNote}
          </div>
        ) : null}
      </SurfaceCard>

      {/* Bilingual Summary Output */}
      {incidentSummary ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-foreground">
              AI Bilingual Incident Summary
            </h2>
            <StatusBadge
              tone={incidentSummary.fallbackUsed ? "warning" : "success"}
            >
              {incidentSummary.fallbackUsed
                ? "Standard Rule Summary"
                : "AI Assisted Summary"}
            </StatusBadge>
          </div>
          <p className="text-[13px] text-foreground">
            {incidentSummary.data.detailedSummary}
          </p>
          {incidentSummary.data.shortSummaryOdia ? (
            <p className="text-[12px] text-text-secondary">
              Odia: {incidentSummary.data.shortSummaryOdia}
            </p>
          ) : null}
        </SurfaceCard>
      ) : null}

      {/* Commander & Replan History with Officer Approval & Old-vs-New Diff */}
      {plans.length > 0 ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-foreground">
              Commander Plans &amp; Replan Revisions ({plans.length})
            </h2>
            {plans.length >= 2 && (
              <StatusBadge tone="info">
                Comparing v{plans[1].planVersion} vs. v{plans[0].planVersion}
              </StatusBadge>
            )}
          </div>

          {plans.length >= 2 && (
            <div className="rounded-xl border border-primary/25 bg-primary-soft/20 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
                <ArrowLeftRight className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>
                  Dynamic Replan Comparison: v{plans[1].planVersion} ({plans[1].triggerReason}) → v{plans[0].planVersion} ({plans[0].triggerReason})
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-[12px]">
                <div className="rounded-lg border border-border bg-surface p-2.5 space-y-1">
                  <p className="font-semibold text-text-secondary">
                    Previous Plan v{plans[1].planVersion} ({plans[1].approvalStatus})
                  </p>
                  <p className="text-foreground">{plans[1].situationSummary}</p>
                  <p className="text-text-muted">
                    Teams:{" "}
                    {plans[1].recommendedTeams
                      .map((t) => t.teamName ?? t.teamId)
                      .join(", ") || "None"}
                  </p>
                </div>
                <div className="rounded-lg border border-primary/35 bg-surface p-2.5 space-y-1">
                  <p className="font-semibold text-primary">
                    Revised Plan v{plans[0].planVersion} ({plans[0].approvalStatus})
                  </p>
                  <p className="text-foreground">{plans[0].situationSummary}</p>
                  <p className="text-text-secondary">
                    Updated Teams:{" "}
                    {plans[0].recommendedTeams
                      .map((t) => `${t.teamName ?? t.teamId}${t.suitabilityScore !== undefined ? ` (${t.suitabilityScore})` : ""}`)
                      .join(", ") || "None"}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {plans.map((plan) => (
              <div
                key={plan.planId}
                className="rounded-lg border border-border bg-surface-secondary/40 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold text-foreground">
                      v{plan.planVersion} · {plan.triggerReason}
                    </span>
                    <StatusBadge
                      tone={
                        plan.modelName.includes("fallback") ? "warning" : "info"
                      }
                    >
                      {plan.modelName.includes("fallback")
                        ? "Rule-Based Plan"
                        : "AI Assisted Plan"}
                    </StatusBadge>
                  </div>
                  <StatusBadge
                    tone={
                      plan.approvalStatus === "APPROVED"
                        ? "success"
                        : plan.approvalStatus === "REJECTED"
                          ? "critical"
                          : "warning"
                    }
                  >
                    {plan.approvalStatus}
                  </StatusBadge>
                </div>

                <p className="text-[13px] text-foreground">
                  {plan.situationSummary}
                </p>

                {plan.recommendedTeams.length > 0 ? (
                  <div className="text-[12px] text-text-secondary">
                    <span className="font-medium text-foreground">
                      Recommended patrol teams:
                    </span>{" "}
                    {plan.recommendedTeams
                      .map(
                        (t) =>
                          `${t.teamName ?? t.teamId}${t.suitabilityScore !== undefined ? ` (score ${t.suitabilityScore})` : ""}${t.estimatedEtaMinutes !== undefined ? ` ~${t.estimatedEtaMinutes} min` : ""}`,
                      )
                      .join(" · ")}
                  </div>
                ) : null}

                {(plan.confirmedFacts.length > 0 || plan.uncertainties.length > 0 || (plan.unresolvedConcerns?.length ?? 0) > 0) && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[11px]">
                    {plan.confirmedFacts.length > 0 && (
                      <div className="rounded-md bg-surface/70 p-2">
                        <p className="font-semibold text-foreground">Confirmed Facts</p>
                        <ul className="mt-1 list-disc pl-4 text-text-secondary space-y-0.5">
                          {plan.confirmedFacts.slice(0, 4).map((f, idx) => (
                            <li key={idx}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {(plan.uncertainties.length > 0 || (plan.unresolvedConcerns?.length ?? 0) > 0) && (
                      <div className="rounded-md bg-surface/70 p-2">
                        <p className="font-semibold text-warning">Uncertainties &amp; Unresolved</p>
                        <ul className="mt-1 list-disc pl-4 text-text-secondary space-y-0.5">
                          {[...plan.uncertainties, ...(plan.unresolvedConcerns ?? [])]
                            .slice(0, 4)
                            .map((u, idx) => (
                              <li key={idx}>{u}</li>
                            ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {plan.communityAlertDraft ? (
                  <p className="text-[12px] text-text-secondary rounded-md border border-border/60 bg-surface p-2">
                    <span className="font-medium text-foreground">
                      Draft Safety Alert ({plan.communityAlertDraft.language}):
                    </span>{" "}
                    {plan.communityAlertDraft.message}
                  </p>
                ) : null}

                {plan.approvalStatus === "PENDING_REVIEW" ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        setPendingDecisionDialog({
                          planId: plan.planId,
                          decision: "APPROVED",
                        })
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-medium text-white hover:bg-primary-hover disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Approve Plan
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        setPendingDecisionDialog({
                          planId: plan.planId,
                          decision: "MODIFIED",
                        })
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-medium text-foreground hover:bg-surface-secondary disabled:opacity-60"
                    >
                      Modify &amp; Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        setPendingDecisionDialog({
                          planId: plan.planId,
                          decision: "REJECTED",
                        })
                      }
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-medium text-danger hover:bg-surface-secondary disabled:opacity-60"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Reject Plan
                    </button>
                  </div>
                ) : (plan.approvalStatus === "APPROVED" || plan.approvalStatus === "MODIFIED") ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link
                      href={`/officer/incidents/${plan.incidentId}`}
                      className="gs-btn-primary inline-flex h-8 items-center rounded-lg px-3 text-[12px] font-medium"
                    >
                      Open Incident to Confirm Dispatch
                    </Link>
                    <Link
                      href="/officer/alerts"
                      className="gs-btn-secondary inline-flex h-8 items-center rounded-lg px-3 text-[12px] font-medium"
                    >
                      Open Village Alerts to Publish Draft
                    </Link>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </SurfaceCard>
      ) : null}

      {/* 2. Division Situation Briefing */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Division Situation Briefing
            </h2>
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleGenerateBriefing()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-medium text-foreground hover:bg-surface-secondary disabled:opacity-60"
          >
            {busyAction === "briefing"
              ? "Generating Briefing..."
              : "Generate Shift Briefing"}
          </button>
        </div>

        {briefing ? (
          <div className="space-y-2.5 text-[13px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-foreground">
                {briefing.data.briefingTitle}
              </span>
              <div className="flex items-center gap-2">
                <StatusBadge
                  tone={
                    briefing.data.overallThreatLevel === "CRITICAL"
                      ? "critical"
                      : briefing.data.overallThreatLevel === "HIGH"
                        ? "warning"
                        : "info"
                  }
                >
                  Threat: {briefing.data.overallThreatLevel}
                </StatusBadge>
                <StatusBadge tone={briefing.fallbackUsed ? "warning" : "success"}>
                  {briefing.fallbackUsed
                    ? "Rule-Based Summary"
                    : "AI Briefing"}
                </StatusBadge>
              </div>
            </div>
            <p className="text-foreground">{briefing.data.executiveBrief}</p>
            <p className="text-[12px] text-text-secondary">
              Patrol readiness: {briefing.data.patrolReadinessNotes}
            </p>
            {briefing.data.hotspotSummaries.length > 0 ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {briefing.data.hotspotSummaries.map((hs, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-border bg-surface-secondary/40 p-2.5 text-[12px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{hs.areaName}</span>
                      <StatusBadge tone="warning">{hs.riskLevel}</StatusBadge>
                    </div>
                    <p className="mt-0.5 text-text-secondary">{hs.summary}</p>
                  </div>
                ))}
              </div>
            ) : null}
            {briefing.data.publicAdvisoryDrafts.length > 0 ? (
              <div className="space-y-1.5 rounded-lg border border-border bg-surface-secondary/30 p-2.5 text-[12px]">
                <p className="font-semibold text-foreground">
                  Suggested Public Advisory Drafts (Requires Officer Approval):
                </p>
                {briefing.data.publicAdvisoryDrafts.map((draft) => (
                  <p key={draft.draftId} className="text-text-secondary">
                    <span className="font-medium text-foreground">{draft.headline}:</span>{" "}
                    {draft.messageBody}
                  </p>
                ))}
              </div>
            ) : null}
            {briefing.data.pendingHumanDecisions.length > 0 ? (
              <ul className="list-disc pl-5 text-[12px] text-text-secondary">
                {briefing.data.pendingHumanDecisions.map((d, idx) => (
                  <li key={idx}>{d}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <p className="text-[13px] text-text-secondary">
            Click &ldquo;Generate Shift Briefing&rdquo; to compile active
            incidents, pending sightings, responder availability, and road
            obstructions across Odisha Forest Division.
          </p>
        )}
      </SurfaceCard>

      {/* Real-time Member 3 Reassessment Signals */}
      {realtime.aiPlanEvents.length > 0 ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Live Patrol Reassessment Signals
            </h2>
          </div>
          <div className="space-y-2">
            {realtime.aiPlanEvents.map((plan) => (
              <div
                key={plan.eventId}
                className="rounded-lg border border-warning/40 bg-warning/10 p-3 space-y-1 text-[12px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    {plan.triggerReason}
                  </span>
                  <StatusBadge tone="warning">Officer Approval Required</StatusBadge>
                </div>
                <p className="text-text-secondary">
                  Incident {plan.incidentId} ·{" "}
                  {new Date(plan.timestamp).toLocaleTimeString()}
                </p>
              </div>
            ))}
          </div>
        </SurfaceCard>
      ) : null}

      {/* 3. AI Audit Logs & Fallback History */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-foreground">
            Decision History &amp; AI Activity Log
          </h2>
          <span className="text-[11px] text-text-muted">
            Officer approval required for all actions
          </span>
        </div>

        {!auditBundle ||
        (auditBundle.operationAudits.length === 0 &&
          auditBundle.persistedAnalyses.length === 0 &&
          (auditBundle.commanderAudits?.length ?? 0) === 0) ? (
          <p className="text-[13px] text-text-secondary">
            No AI operation audits recorded in this runtime yet. Run any
            evaluation, briefing, or summary above to inspect audit entries.
          </p>
        ) : (
          <div className="space-y-2 text-[12px]">
            {(auditBundle.commanderAudits ?? []).slice(0, 8).map((cmd) => (
              <div
                key={cmd.planId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary-soft/15 px-3 py-2"
              >
                <div>
                  <span className="font-semibold text-foreground">
                    COMMANDER v{cmd.planVersion} · {cmd.triggerReason}
                  </span>
                  <span className="ml-2 text-text-secondary">
                    {cmd.modelName.includes("fallback") ? "Rule-Based" : "AI Assisted"} · Incident {cmd.incidentId.slice(0, 8)}
                  </span>
                  {cmd.officerDecisions && cmd.officerDecisions.length > 0 && (
                    <p className="text-[11px] text-text-muted">
                      Latest officer action: {cmd.officerDecisions[cmd.officerDecisions.length - 1].decision}{" "}
                      {cmd.officerDecisions[cmd.officerDecisions.length - 1].notes ||
                        cmd.officerDecisions[cmd.officerDecisions.length - 1].rejectionReason ||
                        ""}
                    </p>
                  )}
                </div>
                <StatusBadge
                  tone={
                    cmd.approvalStatus === "APPROVED"
                      ? "success"
                      : cmd.approvalStatus === "REJECTED"
                        ? "critical"
                        : "warning"
                  }
                >
                  {cmd.approvalStatus}
                </StatusBadge>
              </div>
            ))}

            {auditBundle.operationAudits.slice(0, 10).map((entry) => (
              <div
                key={entry.auditId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2"
              >
                <div>
                  <span className="font-semibold text-foreground">
                    {entry.operation}
                  </span>
                  <span className="ml-2 text-text-secondary">
                    {entry.model.includes("fallback") ? "Rule Engine" : "AI Advisor"} · {entry.processingTime}ms
                  </span>
                  {entry.outputSummary ? (
                    <p className="text-[11px] text-text-muted">
                      {entry.outputSummary}
                    </p>
                  ) : null}
                </div>
                <StatusBadge
                  tone={
                    entry.model.includes("fallback")
                      ? "warning"
                      : entry.success
                        ? "success"
                        : "critical"
                  }
                >
                  {entry.errorCode ?? entry.status}
                </StatusBadge>
              </div>
            ))}

            {auditBundle.persistedAnalyses.slice(0, 5).map((dbRow) => (
              <div
                key={dbRow.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-surface-secondary/30 px-3 py-2"
              >
                <div>
                  <span className="font-medium text-foreground">
                    Evidence Screening Summary
                  </span>
                  <p className="text-[11px] text-text-secondary">
                    {dbRow.summary ?? `Report ${dbRow.reportId}`}
                  </p>
                </div>
                <StatusBadge tone="info">{dbRow.status}</StatusBadge>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>

      {pendingDecisionDialog && (
        <ActionConfirmationDialog
          open={Boolean(pendingDecisionDialog)}
          title={`${pendingDecisionDialog.decision} AI Commander Plan`}
          description="Record your Forest Officer review comment or modification rationale. All review decisions are saved in the audit log."
          confirmLabel={`Confirm ${pendingDecisionDialog.decision}`}
          requireNote={pendingDecisionDialog.decision === "REJECTED"}
          noteLabel={
            pendingDecisionDialog.decision === "REJECTED"
              ? "Rejection reason"
              : "Officer review comment"
          }
          notePlaceholder={
            pendingDecisionDialog.decision === "REJECTED"
              ? "Specify why the recommended patrol plan needs revision..."
              : "Optional dispatch or patrol coordination guidance..."
          }
          isDemo={false}
          onCancel={() => setPendingDecisionDialog(null)}
          onConfirm={async (note) => {
            await handlePlanDecision(
              pendingDecisionDialog.planId,
              pendingDecisionDialog.decision,
              note,
            );
          }}
        />
      )}
    </div>
  );
}
