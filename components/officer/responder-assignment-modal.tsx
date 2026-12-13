"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Navigation,
  Radio,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { formatShortTimestamp } from "@/lib/operations/lifecycle";
import type { ResponderAvailabilityStatus, ResponderSummary } from "@/types";
import { ResponderAvailabilityBadge } from "./incident-badges";

interface CandidateScoreSummary {
  responderId: string;
  teamName?: string;
  eligible: boolean;
  disqualificationReason?: string;
  suitabilityScore: number;
  distanceMeters: number;
  estimatedTravelMinutes: number;
  isStraightLineApprox: boolean;
  distanceLabel?: string;
  routeFeasible: boolean;
  obstructedByIds: string[];
  activeAssignmentCount?: number;
  maxWorkload?: number;
  reasons: string[];
}

const EMPTY_CANDIDATES_MAP = new Map<string, CandidateScoreSummary>();

interface ResponderAssignmentModalProps {
  open: boolean;
  incidentId?: string;
  incidentCode: string;
  incidentLocation: string;
  currentlyAssignedId?: string;
  initialInstructions?: string;
  responders: readonly ResponderSummary[];
  isDemo: boolean;
  onClose: () => void;
  onAssign: (params: {
    responderId: string;
    instructions: string;
  }) => Promise<{ ok: boolean; errorMessage?: string }>;
}

export function ResponderAssignmentModal({
  open,
  incidentId,
  incidentCode,
  incidentLocation,
  currentlyAssignedId,
  initialInstructions,
  responders,
  isDemo,
  onClose,
  onAssign,
}: ResponderAssignmentModalProps) {
  const [query, setQuery] = useState("");
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "AVAILABLE" | "ALL" | ResponderAvailabilityStatus
  >("AVAILABLE");
  const [selectedId, setSelectedId] = useState<string>("");
  const [instructions, setInstructions] = useState(
    initialInstructions ??
      `Proceed to ${incidentLocation} buffer perimeter and report sector observation.`,
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [candidateSnapshot, setCandidateSnapshot] = useState<{
    incidentId: string;
    byResponderId: Map<string, CandidateScoreSummary>;
    sourceLabel: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || isDemo || !incidentId) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    const targetIncidentId = incidentId;

    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setLoadingCandidates(true);
      try {
        const res = await fetch(
          `${API_ENDPOINTS.geo.snapshot}?incidentId=${encodeURIComponent(targetIncidentId)}`,
          {
            cache: "no-store",
            credentials: "include",
            signal: controller.signal,
          },
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          realtimeConnected?: boolean;
          candidates?: CandidateScoreSummary[];
        };
        if (cancelled) return;
        const nextMap = new Map<string, CandidateScoreSummary>();
        for (const item of json.candidates ?? []) {
          if (item && typeof item.responderId === "string") {
            nextMap.set(item.responderId, item);
          }
        }
        setCandidateSnapshot({
          incidentId: targetIncidentId,
          byResponderId: nextMap,
          sourceLabel: json.realtimeConnected
            ? "Member 3 Live Patrol Suitability Engine"
            : "PostGIS / DB Straight-Line Suitability Fallback",
        });
      } catch {
        // Non-blocking advisory signal: manual responder list remains available
      } finally {
        if (!cancelled) {
          setLoadingCandidates(false);
        }
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [incidentId, isDemo, open]);

  const candidatesByResponderId =
    candidateSnapshot && candidateSnapshot.incidentId === incidentId
      ? candidateSnapshot.byResponderId
      : EMPTY_CANDIDATES_MAP;

  const candidateSourceLabel =
    candidateSnapshot && candidateSnapshot.incidentId === incidentId
      ? candidateSnapshot.sourceLabel
      : null;

  const filteredResponders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = responders.filter((resp) => {
      if (
        availabilityFilter !== "ALL" &&
        resp.availability !== availabilityFilter
      ) {
        return false;
      }
      if (!q) return true;
      return `${resp.unitCode} ${resp.name} ${resp.operationalArea}`
        .toLowerCase()
        .includes(q);
    });

    if (candidatesByResponderId.size === 0) {
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      const ca = candidatesByResponderId.get(a.id);
      const cb = candidatesByResponderId.get(b.id);
      if (ca && !cb) return -1;
      if (!ca && cb) return 1;
      if (!ca || !cb) return 0;
      if (ca.eligible !== cb.eligible) return ca.eligible ? -1 : 1;
      if (cb.suitabilityScore !== ca.suitabilityScore) {
        return cb.suitabilityScore - ca.suitabilityScore;
      }
      return ca.distanceMeters - cb.distanceMeters;
    });
  }, [availabilityFilter, candidatesByResponderId, query, responders]);

  const availableCount = responders.filter(
    (r) => r.availability === "AVAILABLE",
  ).length;

  if (!open) return null;

  const selectedResponder = responders.find((r) => r.id === selectedId);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId) {
      setError("Select an available responder unit first.");
      return;
    }
    if (instructions.trim().length < 4) {
      setError("Enter clear dispatch instructions before confirming.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await onAssign({
        responderId: selectedId,
        instructions: instructions.trim(),
      });
      if (!res.ok) {
        setError(res.errorMessage ?? "Unable to assign responder.");
      } else {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/35 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-responder-title"
    >
      <div className="gs-surface-raised flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl p-5">
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3.5">
          <div>
            <p className="font-mono text-[12px] font-semibold text-primary">
              {incidentCode} · {incidentLocation}
            </p>
            <h3
              id="assign-responder-title"
              className="mt-0.5 text-[18px] font-semibold text-foreground"
            >
              Assign Field Responder
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close responder assignment dialog"
            className="gs-btn-secondary flex h-8 w-8 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto pr-0.5"
        >
          {isDemo && (
            <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-secondary/75 px-3 py-2 text-[12px] text-text-secondary">
              <AlertTriangle
                className="h-3.5 w-3.5 text-warning shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Demo Mode: Updates shared local assignment state only. Real GPS
                routing and live dispatch alerts require backend integration.
              </span>
            </div>
          )}

          {/* Search & Availability Filter */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search unit ID, team name, or sector..."
                aria-label="Search field responders"
                className="gs-surface-recessed h-9 w-full rounded-xl pl-8.5 pr-3 text-[13px] text-foreground placeholder:text-text-muted"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAvailabilityFilter("AVAILABLE")}
                className={`rounded-xl px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  availabilityFilter === "AVAILABLE"
                    ? "bg-primary-soft text-primary"
                    : "gs-surface-soft text-text-secondary"
                }`}
              >
                Available ({availableCount})
              </button>
              <button
                type="button"
                onClick={() => setAvailabilityFilter("ALL")}
                className={`rounded-xl px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  availabilityFilter === "ALL"
                    ? "bg-primary-soft text-primary"
                    : "gs-surface-soft text-text-secondary"
                }`}
              >
                All ({responders.length})
              </button>
            </div>
          </div>

          {!isDemo && incidentId && (loadingCandidates || candidatesByResponderId.size > 0) && (
            <div className="flex items-start gap-2 rounded-xl border border-primary/25 bg-primary-soft/35 px-3 py-2 text-[12px] text-text-secondary">
              <Sparkles
                className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                {loadingCandidates
                  ? "Calculating Member 3 patrol suitability, live GPS proximity, and route feasibility..."
                  : `${candidateSourceLabel ?? "Patrol Suitability Engine"}: Units ranked by suitability score. Advisory only — explicit officer confirmation required.`}
              </span>
            </div>
          )}

          {/* Responder List */}
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {filteredResponders.length === 0 ? (
              <p className="rounded-xl border border-border bg-surface-secondary/50 p-4 text-center text-[13px] text-text-secondary">
                No responder units match the current search or availability filter.
              </p>
            ) : (
              filteredResponders.map((resp, idx) => {
                const isAvailable = resp.availability === "AVAILABLE";
                const isAlreadyHere = currentlyAssignedId === resp.id;
                const selected = selectedId === resp.id;
                const disabled = !isAvailable || isAlreadyHere;
                const candidate = candidatesByResponderId.get(resp.id);
                const distanceKm = candidate
                  ? (candidate.distanceMeters / 1000).toFixed(1)
                  : null;

                return (
                  <label
                    key={resp.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3 transition-colors ${
                      selected
                        ? "border-primary bg-primary-soft/45"
                        : disabled
                          ? "border-border-subtle bg-surface-secondary/45 opacity-70 cursor-not-allowed"
                          : "border-border bg-surface hover:bg-surface-secondary/60 cursor-pointer"
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="radio"
                        name="responderUnit"
                        value={resp.id}
                        checked={selected}
                        disabled={disabled}
                        onChange={() => {
                          setError(null);
                          setSelectedId(resp.id);
                        }}
                        className="mt-1 h-4 w-4 accent-primary"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[12px] font-semibold text-foreground">
                            {resp.unitCode}
                          </span>
                          <span className="text-[13px] font-medium text-foreground">
                            {resp.name}
                          </span>
                          {candidate && candidate.eligible && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                idx === 0
                                  ? "bg-primary-soft text-primary"
                                  : "bg-surface-secondary text-text-secondary"
                              }`}
                            >
                              Score {candidate.suitabilityScore}/100
                            </span>
                          )}
                          {candidate && !candidate.eligible && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-danger">
                              Ineligible
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12px] text-text-secondary">
                          Sector: {resp.operationalArea}
                          {resp.currentIncidentCode
                            ? ` · Assigned to ${resp.currentIncidentCode}`
                            : ""}
                        </p>
                        {candidate && (
                          <div className="mt-1 space-y-0.5 text-[11px]">
                            <p className="flex flex-wrap items-center gap-1.5 text-text-secondary">
                              <Navigation
                                className="h-3 w-3 text-primary shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-mono gs-tabular">
                                {distanceKm} km · ~{candidate.estimatedTravelMinutes} min
                              </span>
                              <span>
                                {candidate.isStraightLineApprox
                                  ? "(straight-line est.)"
                                  : "(routed)"}
                              </span>
                              {(!candidate.routeFeasible ||
                                candidate.obstructedByIds.length > 0) && (
                                <span className="inline-flex items-center gap-1 font-medium text-warning">
                                  <ShieldAlert
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  Route obstructed ({candidate.obstructedByIds.length})
                                </span>
                              )}
                            </p>
                            {(candidate.disqualificationReason || candidate.reasons[0]) && (
                              <p className="text-text-muted truncate">
                                {candidate.disqualificationReason ?? candidate.reasons[0]}
                              </p>
                            )}
                          </div>
                        )}
                        {resp.lastLocationUpdateIso && (
                          <p className="mt-0.5 font-mono text-[11px] text-text-muted gs-tabular">
                            Last check-in: {formatShortTimestamp(resp.lastLocationUpdateIso)}
                            {resp.lastKnownSectorLabel
                              ? ` · ${resp.lastKnownSectorLabel}`
                              : ""}
                          </p>
                        )}
                      </div>
                    </div>

                    <ResponderAvailabilityBadge status={resp.availability} />
                  </label>
                );
              })
            )}
          </div>

          {/* Instructions */}
          <div>
            <label
              htmlFor="assignment-instructions"
              className="block text-[13px] font-medium text-foreground mb-1"
            >
              Assignment instructions <span className="text-danger">*</span>
            </label>
            <textarea
              id="assignment-instructions"
              rows={2}
              value={instructions}
              onChange={(event) => {
                setError(null);
                setInstructions(event.target.value);
              }}
              placeholder="Specific sector patrol, community perimeter buffer, or verification instructions..."
              className="gs-surface-recessed w-full rounded-xl p-3 text-[13px] text-foreground placeholder:text-text-muted"
            />
          </div>

          {error && (
            <p role="alert" className="text-[12px] font-medium text-danger">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3.5">
            <span className="text-[12px] text-text-muted">
              {selectedResponder
                ? `Selected: ${selectedResponder.unitCode} (${selectedResponder.operationalArea})`
                : "Explicit officer confirmation required"}
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="gs-btn-secondary rounded-xl px-4 py-2 text-[13px] font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium"
              >
                <Radio className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? "Assigning..." : "Confirm assignment"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
