"use client";

import { useCallback, useEffect, useState } from "react";
import { History, Plus, Radio, RefreshCw, Shield, Users, X } from "lucide-react";
import { ActionConfirmationDialog } from "@/components/officer/action-confirmation-dialog";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { useOperations } from "@/hooks/use-operations";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { useRealtime } from "@/providers/realtime-provider";

interface PatrolTeamDto {
  id: string;
  name: string;
  divisionId: string;
  leaderResponderId: string | null;
  memberResponderIds: string[];
  isActive: boolean;
  updatedAt: string;
}

interface ResponderAssignmentHistoryItem {
  id: string;
  status: string;
  instructions?: string | null;
  createdAt: string;
  completedAt?: string | null;
  incident?: {
    id: string;
    title: string;
    village?: string | null;
    riskLevel?: string;
  } | null;
}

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

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function OfficerRespondersView() {
  const { session } = useAuth();
  const {
    responders,
    incidents,
    loading,
    error,
    isDemoData,
    refreshWorkspace,
    assignResponder,
  } = useOperations();
  const realtime = useRealtime();

  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");
  const [instructions, setInstructions] = useState(
    "Proceed to verified coordinates and secure perimeter corridor.",
  );
  const [busyResponderId, setBusyResponderId] = useState<string | null>(null);
  const [pendingDispatchResponderId, setPendingDispatchResponderId] = useState<
    string | null
  >(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "warning" | "critical";
    message: string;
  } | null>(null);

  const [teams, setTeams] = useState<PatrolTeamDto[]>([]);
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [teamDivision, setTeamDivision] = useState("Odisha Forest Division");
  const [teamLeaderId, setTeamLeaderId] = useState("");
  const [teamMemberIds, setTeamMemberIds] = useState<string[]>([]);
  const [savingTeam, setSavingTeam] = useState(false);

  const [historyResponderId, setHistoryResponderId] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<ResponderAssignmentHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadPatrolTeams = useCallback(async () => {
    if (isDemoData) return;
    try {
      const res = await fetch("/api/v1/patrol-teams", {
        cache: "no-store",
        credentials: "include",
      });
      if (!res.ok) return;
      const json = (await res.json()) as { teams?: PatrolTeamDto[] };
      setTeams(json.teams ?? []);
    } catch {
      // ignore non-fatal
    }
  }, [isDemoData]);

  useEffect(() => {
    void Promise.resolve().then(() => loadPatrolTeams());
  }, [loadPatrolTeams]);

  const handleOpenHistory = async (responderId: string) => {
    setHistoryResponderId(responderId);
    setLoadingHistory(true);
    setHistoryItems([]);
    try {
      if (isDemoData) {
        return;
      }
      const res = await fetch(
        `${API_ENDPOINTS.assignments.list}?responderId=${encodeURIComponent(responderId)}&limit=15`,
        { cache: "no-store", credentials: "include" },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          assignments?: ResponderAssignmentHistoryItem[];
        };
        setHistoryItems(json.assignments ?? []);
      }
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleCreateTeam = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDemoData || !teamName.trim()) return;
    setSavingTeam(true);
    try {
      const res = await fetch("/api/v1/patrol-teams", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: teamName.trim(),
          divisionId: teamDivision.trim() || "Odisha Forest Division",
          leaderResponderId: teamLeaderId || null,
          memberResponderIds: teamMemberIds,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;
      if (!res.ok) {
        setNotice({
          tone: "warning",
          message: json?.message ?? "Failed to create patrol team.",
        });
        return;
      }
      setTeamName("");
      setTeamLeaderId("");
      setTeamMemberIds([]);
      setShowCreateTeam(false);
      setNotice({ tone: "success", message: "Patrol team saved." });
      await loadPatrolTeams();
      await refreshWorkspace();
    } finally {
      setSavingTeam(false);
    }
  };

  const handleToggleTeamActive = async (team: PatrolTeamDto) => {
    if (isDemoData) return;
    await fetch("/api/v1/patrol-teams", {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        teamId: team.id,
        isActive: !team.isActive,
      }),
    });
    await loadPatrolTeams();
  };

  const dispatchableIncidents = incidents.filter(
    (inc) =>
      !inc.id.startsWith("report:") &&
      inc.operationalStatus !== "RESOLVED" &&
      inc.verificationStatus === "VERIFIED",
  );

  const activeIncident =
    dispatchableIncidents.find((i) => i.id === selectedIncidentId) ??
    dispatchableIncidents[0] ??
    null;

  const handleDispatch = async (responderId: string, overrideNote?: string) => {
    if (!activeIncident) {
      setNotice({
        tone: "warning",
        message: "Select or verify an incident first before assigning a patrol unit.",
      });
      return;
    }

    setBusyResponderId(responderId);
    setNotice(null);
    try {
      const res = await assignResponder({
        incidentId: activeIncident.id,
        responderId,
        instructions: overrideNote || instructions,
      });

      if (res.ok) {
        setNotice({
          tone: "success",
          message: `Dispatched unit to ${activeIncident.code} · ${activeIncident.title}.`,
        });
      } else {
        setNotice({
          tone: "warning",
          message: res.error.message,
        });
      }
    } finally {
      setBusyResponderId(null);
      setPendingDispatchResponderId(null);
    }
  };

  const pendingResponder = responders.find(
    (r) => r.id === pendingDispatchResponderId,
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Field Coordination · Patrol Readiness &amp; Dispatch
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Patrol Responders
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Monitor live unit availability and GPS locations, organize patrol teams, and dispatch responders to verified incidents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDemoData && (
            <SampleDataNotice label="Demo Mode · Local sample patrol roster" />
          )}
          <StatusBadge
            tone={realtime.socketState === "connected" ? "success" : "neutral"}
            showDot
          >
            {realtime.socketState === "connected"
              ? "Live Roster Active"
              : `Status: ${realtime.socketState}`}
          </StatusBadge>
          <button
            type="button"
            onClick={() => void refreshWorkspace()}
            className="gs-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh Roster
          </button>
        </div>
      </header>

      {error ? (
        <SurfaceCard elevation="soft" padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="font-medium text-danger">
              Unable to load responder roster: {error.message}
            </span>
            <button
              type="button"
              onClick={() => void refreshWorkspace()}
              className="gs-btn-secondary rounded-lg px-2.5 py-1 text-[12px] font-medium"
            >
              Retry
            </button>
          </div>
        </SurfaceCard>
      ) : null}

      {notice ? (
        <SurfaceCard elevation="soft" padding="sm">
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="font-medium text-foreground">{notice.message}</span>
            <StatusBadge tone={notice.tone}>{notice.tone}</StatusBadge>
          </div>
        </SurfaceCard>
      ) : null}

      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-[14px] font-semibold text-foreground">
            Officer-Approved Dispatch Target
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="text-[12px] text-text-secondary">
            Verified incident for dispatch
            <select
              value={activeIncident?.id ?? ""}
              onChange={(e) => setSelectedIncidentId(e.target.value)}
              className="gs-surface-recessed mt-1 min-h-10 w-full rounded-xl px-2.5 py-2 text-[13px] leading-snug text-foreground"
            >
              {dispatchableIncidents.length === 0 ? (
                <option value="">No verified incidents ready for dispatch</option>
              ) : (
                dispatchableIncidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.code} · {inc.title} ({inc.operationalStatus})
                  </option>
                ))
              )}
            </select>
          </label>
          <label className="text-[12px] text-text-secondary">
            Dispatch instructions
            <input
              type="text"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
            />
          </label>
        </div>
        <p className="text-[11px] text-text-muted">
          Signed in as {session?.user.fullName ?? "Officer"}. Assignments require
          explicit officer confirmation and notify the selected responder immediately.
        </p>
      </SurfaceCard>

      {realtime.aiPlanEvents.length > 0 ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-warning" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-foreground">
              Real-Time Patrol Reassessment Signals
            </h2>
          </div>
          <div className="space-y-2">
            {realtime.aiPlanEvents.slice(0, 3).map((plan) => (
              <div
                key={plan.eventId}
                className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-[12px]"
              >
                <p className="font-semibold text-foreground">
                  {plan.triggerReason}
                </p>
                <p className="text-text-secondary">
                  Ranked candidates:{" "}
                  {plan.recommendedCandidates
                    .map(
                      (c) =>
                        `${c.teamName} (score ${c.suitabilityScore}, ~${c.estimatedTravelMinutes} min)`,
                    )
                    .join(" · ") || "None available"}
                </p>
              </div>
            ))}
          </div>
        </SurfaceCard>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {loading && responders.length === 0 ? (
          <SurfaceCard elevation="raised" padding="md">
            <p className="text-[13px] text-text-secondary">
              Loading patrol units...
            </p>
          </SurfaceCard>
        ) : responders.length === 0 ? (
          <SurfaceCard elevation="raised" padding="md">
            <p className="text-[13px] text-text-secondary">
              No patrol responder units are registered yet.
            </p>
          </SurfaceCard>
        ) : (
          responders.map((resp) => {
            const liveLoc = realtime.responderLocations[resp.id];
            const liveSt = realtime.responderStatuses[resp.id];
            const incidentCoords = parseCoordsLabel(
              activeIncident?.coordinatesLabel,
            );
            const approxDistance =
              liveLoc && incidentCoords
                ? distanceKm(
                    liveLoc.latitude,
                    liveLoc.longitude,
                    incidentCoords.lat,
                    incidentCoords.lng,
                  )
                : null;

            return (
              <SurfaceCard
                key={resp.id}
                elevation="raised"
                padding="md"
                className="space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                      <h3 className="text-[14px] font-semibold text-foreground">
                        {resp.name}
                      </h3>
                    </div>
                    <p className="text-[12px] text-text-secondary">
                      {resp.unitCode} · {resp.operationalArea}
                    </p>
                  </div>
                  <StatusBadge
                    tone={
                      resp.availability === "AVAILABLE"
                        ? "success"
                        : resp.availability === "OFF_DUTY"
                          ? "neutral"
                          : "info"
                    }
                  >
                    {liveSt?.status ?? resp.availability}
                  </StatusBadge>
                </div>

                <div className="space-y-1 text-[12px] text-text-secondary">
                  <p>
                    Live GPS:{" "}
                    {liveLoc
                      ? `${liveLoc.latitude.toFixed(4)}, ${liveLoc.longitude.toFixed(4)} (±${Math.round(liveLoc.accuracyMeters)}m)`
                      : "Awaiting GPS update"}
                  </p>
                  {approxDistance !== null ? (
                    <p>
                      Straight-line approx to incident:{" "}
                      {approxDistance.toFixed(1)} km
                    </p>
                  ) : null}
                  {resp.currentIncidentId ? (
                    <p className="text-foreground font-medium">
                      Assigned to incident{" "}
                      {resp.currentIncidentCode ?? resp.currentIncidentId}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={
                      !activeIncident ||
                      resp.availability !== "AVAILABLE" ||
                      busyResponderId !== null
                    }
                    onClick={() => setPendingDispatchResponderId(resp.id)}
                    className="gs-btn-primary inline-flex h-9 flex-1 items-center justify-center rounded-xl px-3 text-[12px] font-medium disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busyResponderId === resp.id
                      ? "Dispatching..."
                      : resp.availability === "AVAILABLE" && activeIncident
                        ? `Assign to ${activeIncident.code}`
                        : resp.availability === "AVAILABLE"
                          ? "No Verified Incident Target"
                          : `Unit ${resp.availability}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenHistory(resp.id)}
                    className="gs-btn-secondary inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-[12px] font-medium"
                  >
                    <History className="h-3.5 w-3.5" aria-hidden="true" />
                    History
                  </button>
                </div>
              </SurfaceCard>
            );
          })
        )}
      </div>

      {/* Patrol Teams Management */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-foreground">
              Patrol Teams &amp; Division Roster ({teams.length})
            </h2>
            <p className="text-[12px] text-text-secondary">
              Organize responders into teams, designate team leaders, assign forest divisions, and toggle active status.
            </p>
          </div>
          {!isDemoData && (
            <button
              type="button"
              onClick={() => setShowCreateTeam((prev) => !prev)}
              className="gs-btn-primary inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{showCreateTeam ? "Close Form" : "Create Patrol Team"}</span>
            </button>
          )}
        </div>

        {showCreateTeam && (
          <form
            onSubmit={handleCreateTeam}
            className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface-secondary/40 p-3 md:grid-cols-3"
          >
            <label className="text-[12px] text-text-secondary">
              Team Name
              <input
                type="text"
                required
                minLength={2}
                placeholder="e.g., Similipal Rapid Alpha"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              />
            </label>
            <label className="text-[12px] text-text-secondary">
              Forest Division
              <input
                type="text"
                required
                minLength={2}
                value={teamDivision}
                onChange={(e) => setTeamDivision(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              />
            </label>
            <label className="text-[12px] text-text-secondary">
              Team Leader
              <select
                value={teamLeaderId}
                onChange={(e) => setTeamLeaderId(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              >
                <option value="">Select leader (optional)</option>
                {responders.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.unitCode})
                  </option>
                ))}
              </select>
            </label>
            <div className="md:col-span-3 space-y-1.5">
              <p className="text-[12px] text-text-secondary">Assign Patrol Responders</p>
              <div className="flex flex-wrap gap-2">
                {responders.map((r) => {
                  const checked = teamMemberIds.includes(r.id);
                  return (
                    <label
                      key={r.id}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-[12px]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setTeamMemberIds((prev) =>
                            e.target.checked
                              ? [...prev, r.id]
                              : prev.filter((id) => id !== r.id),
                          )
                        }
                        className="accent-primary"
                      />
                      <span>{r.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="md:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={savingTeam}
                className="gs-btn-primary rounded-xl px-4 py-1.5 text-[12px] font-medium disabled:opacity-60"
              >
                {savingTeam ? "Creating..." : "Save Patrol Team"}
              </button>
            </div>
          </form>
        )}

        {teams.length === 0 ? (
          <p className="text-[12px] text-text-muted">
            No custom multi-responder patrol teams grouped yet. Individual active responder units above are ready for dispatch.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {teams.map((team) => {
              const leader = responders.find((r) => r.id === team.leaderResponderId);
              return (
                <div
                  key={team.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface-secondary/35 p-3 text-[12px]"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground">{team.name}</span>
                      <StatusBadge tone={team.isActive ? "success" : "neutral"}>
                        {team.isActive ? "Active" : "Paused"}
                      </StatusBadge>
                    </div>
                    <p className="text-text-secondary">
                      Division: {team.divisionId} · Members: {team.memberResponderIds.length}
                      {leader ? ` · Leader: ${leader.name}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleTeamActive(team)}
                    className="gs-btn-secondary shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                  >
                    {team.isActive ? "Deactivate" : "Activate"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </SurfaceCard>

      {historyResponderId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/35 p-4 backdrop-blur-[1px]"
        >
          <div className="gs-surface-raised max-h-[85vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl p-5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-[16px] font-semibold text-foreground">
                Responder Assignment History
              </h3>
              <button
                type="button"
                onClick={() => setHistoryResponderId(null)}
                className="gs-btn-secondary rounded-lg p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {loadingHistory ? (
              <p className="text-[13px] text-text-secondary">Loading assignment history...</p>
            ) : historyItems.length === 0 ? (
              <p className="text-[13px] text-text-secondary">
                No past or active assignment logs found for this unit.
              </p>
            ) : (
              <div className="space-y-2">
                {historyItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-border bg-surface-secondary/40 p-3 text-[12px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {item.incident?.title ?? `Incident ${item.incident?.id ?? item.id}`}
                      </span>
                      <StatusBadge tone={item.status === "COMPLETED" ? "success" : "info"}>
                        {item.status}
                      </StatusBadge>
                    </div>
                    {item.instructions && (
                      <p className="mt-1 text-text-secondary">{item.instructions}</p>
                    )}
                    <p className="mt-1 font-mono text-[11px] text-text-muted">
                      Assigned {new Date(item.createdAt).toLocaleString()}
                      {item.completedAt
                        ? ` · Completed ${new Date(item.completedAt).toLocaleString()}`
                        : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ActionConfirmationDialog
        open={Boolean(pendingResponder && activeIncident)}
        title={`Dispatch ${pendingResponder?.unitCode ?? "Unit"} to ${activeIncident?.code ?? "Incident"}`}
        description={`Confirm assignment of ${pendingResponder?.name ?? "unit"} to ${activeIncident?.title ?? "incident"} (${activeIncident?.generalLocation ?? ""}).`}
        confirmLabel="Confirm Dispatch"
        noteLabel="Dispatch instructions"
        notePlaceholder={instructions}
        isDemo={isDemoData}
        onCancel={() => setPendingDispatchResponderId(null)}
        onConfirm={async (note) => {
          if (!pendingResponder) return;
          await handleDispatch(pendingResponder.id, note || instructions);
        }}
      />
    </div>
  );
}
