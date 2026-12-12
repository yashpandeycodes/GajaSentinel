"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BrainCircuit, RefreshCw, Sparkles } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { useOperations } from "@/hooks/use-operations";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { useRealtime } from "@/providers/realtime-provider";

type CommanderRecommendationDto = {
  id: string;
  incidentId: string;
  situationSummary: string;
  corridorRisk?: {
    level?: string;
    summary?: string;
  };
  patrolSuggestion?: {
    recommendedAction?: string;
    targetSector?: string;
  };
  advisoryDraft?: {
    english?: string;
    odia?: string;
  };
  recommendedActions?: Array<{
    actionType: string;
    description: string;
    priority?: string;
  }>;
  reasoning?: string;
  requiresOfficerApproval: boolean;
  createdAt: string;
};

function parseCoordsLabel(label?: string): { lat: number; lng: number } | null {
  if (!label) return null;
  const nums = label.match(/-?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return null;
  const lat = Number(nums[0]);
  const lng = Number(nums[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

export function OfficerCommanderView() {
  const { session } = useAuth();
  const { incidents, refreshWorkspace } = useOperations();
  const realtime = useRealtime();

  const [recommendations, setRecommendations] = useState<
    CommanderRecommendationDto[]
  >([]);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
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

  const fetchRecommendationsList = useCallback(
    async (incidentId: string | null) => {
      if (!incidentId) {
        return [] as CommanderRecommendationDto[];
      }
      const res = await fetch(
        `${API_ENDPOINTS.commander.recommendations}?incidentId=${encodeURIComponent(incidentId)}`,
        {
          credentials: "include",
          cache: "no-store",
        },
      );
      if (!res.ok) return [] as CommanderRecommendationDto[];
      const data = (await res.json()) as {
        recommendations?: CommanderRecommendationDto[];
      };
      return data.recommendations ?? [];
    },
    [],
  );

  const loadRecommendations = useCallback(async () => {
    setLoading(true);
    try {
      setRecommendations(await fetchRecommendationsList(targetIncidentId));
    } finally {
      setLoading(false);
    }
  }, [fetchRecommendationsList, targetIncidentId]);

  useEffect(() => {
    let active = true;
    void fetchRecommendationsList(targetIncidentId).then((items) => {
      if (!active) return;
      setRecommendations(items);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchRecommendationsList, targetIncidentId]);

  const handleEvaluateIncident = async () => {
    if (!targetIncident || !session) {
      setStatusMessage({
        tone: "warning",
        text: "Select a real incident first (verify any pending sighting if needed).",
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
        code?: string;
        message?: string;
        recommendation?: CommanderRecommendationDto;
      } | null;

      if (!res.ok) {
        setStatusMessage({
          tone: data?.code === "GEMINI_NOT_CONFIGURED" ? "warning" : "critical",
          text:
            data?.code === "GEMINI_NOT_CONFIGURED"
              ? "Gemini AI Commander requires GEMINI_API_KEY in .env.local. Spatial & patrol reassessment from Member 3 remains live below."
              : data?.message ?? "Commander evaluation failed.",
        });
        return;
      }

      setStatusMessage({
        tone: "success",
        text: "AI Commander assessment generated (officer approval required before acting).",
      });
      await Promise.all([loadRecommendations(), refreshWorkspace()]);
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Gemini AI Commander &amp; Member 3 Reassessment Engine
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Intelligence &amp; AI Commander
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Run advisory corridor &amp; response assessments via Member 4 AI
            Commander and monitor real-time Member 3 patrol reassessment plans.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadRecommendations()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-foreground hover:bg-surface-secondary"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh Briefs
        </button>
      </header>

      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex items-center gap-2">
          <BrainCircuit className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-foreground">
            Request Advisory Evaluation (`POST /api/commander/evaluate`)
          </h2>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 text-[12px] text-text-secondary">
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

          <button
            type="button"
            disabled={!targetIncident || evaluating}
            onClick={() => void handleEvaluateIncident()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-medium text-white hover:bg-primary-hover disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {evaluating ? "Evaluating..." : "Run AI Commander Evaluation"}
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
      </SurfaceCard>

      {realtime.aiPlanEvents.length > 0 ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Real-Time Patrol Reassessments (`ai:plan:revised`)
            </h2>
          </div>
          <div className="space-y-2">
            {realtime.aiPlanEvents.map((plan) => (
              <div
                key={plan.eventId}
                className="rounded-lg border border-warning/40 bg-warning/10 p-3 space-y-1 text-[13px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    {plan.triggerReason}
                  </span>
                  <StatusBadge tone="warning">Officer Approval Required</StatusBadge>
                </div>
                <p className="text-text-secondary">
                  Incident: {plan.incidentId} ·{" "}
                  {new Date(plan.timestamp).toLocaleTimeString()}
                </p>
                <ul className="list-disc pl-5 text-[12px] text-foreground">
                  {plan.recommendedCandidates.map((cand) => (
                    <li key={cand.responderId}>
                      {cand.teamName} — score {cand.suitabilityScore},{" "}
                      {(cand.distanceMeters / 1000).toFixed(1)} km (~
                      {cand.estimatedTravelMinutes} min
                      {cand.isStraightLineApprox ? ", straight-line approx" : ""}
                      ): {cand.reasons.join("; ")}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </SurfaceCard>
      ) : null}

      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <h2 className="text-[15px] font-semibold text-foreground">
          Commander Recommendations ({recommendations.length})
        </h2>

        {loading ? (
          <p className="text-[13px] text-text-secondary">
            Loading stored recommendations...
          </p>
        ) : recommendations.length === 0 ? (
          <p className="text-[13px] text-text-secondary">
            No AI Commander recommendations generated yet in this session.
          </p>
        ) : (
          <div className="space-y-3">
            {recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-lg border border-border bg-surface-secondary/40 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold text-foreground">
                    Incident {rec.incidentId}
                  </span>
                  <StatusBadge tone="info">
                    Requires Officer Approval
                  </StatusBadge>
                </div>
                <p className="text-[13px] text-foreground">
                  {rec.situationSummary}
                </p>
                {rec.reasoning ? (
                  <p className="text-[12px] text-text-secondary">
                    Reasoning: {rec.reasoning}
                  </p>
                ) : null}
                {rec.recommendedActions && rec.recommendedActions.length > 0 ? (
                  <ul className="list-disc pl-5 text-[12px] text-text-secondary">
                    {rec.recommendedActions.map((act, i) => (
                      <li key={i}>
                        <span className="font-medium text-foreground">
                          {act.actionType}:
                        </span>{" "}
                        {act.description}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
