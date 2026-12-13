"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Edit3,
  Languages,
  Radio,
  RefreshCw,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useOperations } from "@/hooks/use-operations";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { useRealtime } from "@/providers/realtime-provider";

type PublishedAlertDto = {
  id: string;
  severity: "HIGH" | "ADVISORY" | "RESOLVED";
  affectedLocality: string;
  affectedVillages?: string[];
  publishedAtLabel: string;
  publishedAtIso: string;
  title: string;
  summary: string;
  odiaTitle?: string;
  odiaMessage?: string;
  expiryIso?: string;
  status?: "ACTIVE" | "CANCELLED";
  guidanceSteps: string[];
  isActive: boolean;
  ackStats?: {
    received: number;
    understood: number;
    needAssistance: number;
    total: number;
  };
};

interface CommanderDraftPlan {
  planId?: string;
  communityAlertDraft?: {
    language?: "or" | "en" | "or-en";
    headline?: string;
    message?: string;
    englishMessage?: string;
    safetyInstructions?: string[];
    targetVillageIds?: string[];
  };
}

function parseVillageList(raw: string): string[] {
  return raw
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
}

export function OfficerAlertsView() {
  const { incidents, isDemoData } = useOperations();
  const realtime = useRealtime();

  const [alerts, setAlerts] = useState<PublishedAlertDto[]>([]);
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isDemoData);
  const [publishing, setPublishing] = useState(false);
  const [importingDraft, setImportingDraft] = useState(false);

  const effectiveAlerts = isDemoData ? [] : alerts;
  const effectiveError = isDemoData ? null : alertsError;
  const effectiveLoading = isDemoData ? false : loading;

  const verifiedIncidents = incidents.filter(
    (inc) => !inc.id.startsWith("report:") && inc.verificationStatus === "VERIFIED",
  );

  const [selectedIncidentId, setSelectedIncidentId] = useState<string>("");
  const [title, setTitle] = useState(
    "Elephant Herd Safety Advisory — Avoid Forest Edge After Dusk",
  );
  const [odiaTitle, setOdiaTitle] = useState("");
  const [affectedLocality, setAffectedLocality] = useState(
    "Chandaka Buffer, Khordha",
  );
  const [affectedVillagesText, setAffectedVillagesText] = useState("");
  const [expiryHours, setExpiryHours] = useState<string>("24");
  const [sourcePlanId, setSourcePlanId] = useState<string>("");
  const [severity, setSeverity] = useState<"advisory" | "warning" | "urgent">(
    "warning",
  );
  const [message, setMessage] = useState(
    "Forest patrol teams verified elephant movement near settlement corridors. Stay indoors after dusk, secure livestock, and keep forest access roads clear for response vehicles.",
  );
  const [odiaMessage, setOdiaMessage] = useState("");
  const [feedback, setFeedback] = useState<{
    tone: "success" | "warning" | "critical";
    text: string;
  } | null>(null);

  const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [editOdiaTitle, setEditOdiaTitle] = useState("");
  const [editOdiaMessage, setEditOdiaMessage] = useState("");
  const [editVillagesText, setEditVillagesText] = useState("");
  const [savingPatchId, setSavingPatchId] = useState<string | null>(null);

  const fetchAlertsList = useCallback(async () => {
    try {
      const res = await fetch(API_ENDPOINTS.alerts.list, {
        credentials: "include",
        cache: "no-store",
      });
      const data = (await res.json().catch(() => null)) as {
        alerts?: PublishedAlertDto[];
        message?: string;
      } | null;
      if (!res.ok) {
        return {
          items: [] as PublishedAlertDto[],
          error:
            data?.message ?? `Alerts API returned HTTP ${res.status}.`,
        };
      }
      return {
        items: data?.alerts ?? [],
        error: null as string | null,
      };
    } catch (err) {
      return {
        items: [] as PublishedAlertDto[],
        error:
          err instanceof Error
            ? err.message
            : "Unable to reach published safety alerts API.",
      };
    }
  }, []);

  const loadAlerts = useCallback(async () => {
    if (isDemoData) return;
    setLoading(true);
    try {
      const res = await fetchAlertsList();
      setAlerts(res.items);
      setAlertsError(res.error);
    } finally {
      setLoading(false);
    }
  }, [fetchAlertsList, isDemoData]);

  useEffect(() => {
    if (isDemoData) return;
    let active = true;
    void fetchAlertsList().then((res) => {
      if (!active) return;
      setAlerts(res.items);
      setAlertsError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchAlertsList, isDemoData]);

  const handleSelectIncident = (incidentId: string) => {
    setSelectedIncidentId(incidentId);
    const inc = verifiedIncidents.find((item) => item.id === incidentId);
    if (!inc) return;
    setAffectedLocality(
      [inc.generalLocation, inc.districtOrArea].filter(Boolean).join(", "),
    );
    setTitle(`Confirmed Elephant Activity — ${inc.generalLocation}`);
    setSeverity(
      inc.priority === "CRITICAL"
        ? "urgent"
        : inc.priority === "HIGH"
          ? "warning"
          : "advisory",
    );
  };

  const handleImportCommanderDraft = async () => {
    if (isDemoData) {
      setFeedback({
        tone: "warning",
        text: "Demo Mode active: sign in with an Officer session to import live AI Commander alert drafts.",
      });
      return;
    }

    setImportingDraft(true);
    setFeedback(null);
    try {
      const divisionParam = encodeURIComponent(
        realtime.divisionId || "Odisha Forest Division",
      );
      const incidentParam = selectedIncidentId
        ? `&incidentId=${encodeURIComponent(selectedIncidentId)}`
        : "";
      const res = await fetch(
        `${API_ENDPOINTS.ai.commander}?divisionId=${divisionParam}${incidentParam}`,
        { credentials: "include", cache: "no-store" },
      );
      const payload = (await res.json().catch(() => null)) as {
        success?: boolean;
        data?: {
          planHistory?: CommanderDraftPlan[];
          situation?: {
            activeRecommendations?: CommanderDraftPlan[];
          };
        };
      } | null;

      const plan =
        payload?.data?.planHistory?.[0] ??
        payload?.data?.situation?.activeRecommendations?.[0];
      const draft = plan?.communityAlertDraft;

      if (!res.ok || !draft) {
        setFeedback({
          tone: "warning",
          text: "No pending AI Commander draft found for this division/incident. Run AI Commander evaluation first or draft manually.",
        });
        return;
      }

      if (draft.headline?.trim()) {
        if (draft.language === "or") {
          setOdiaTitle(draft.headline.trim());
        } else {
          setTitle(draft.headline.trim());
        }
      }
      if (draft.englishMessage?.trim()) {
        setMessage(draft.englishMessage.trim());
      } else if (draft.message?.trim() && draft.language !== "or") {
        setMessage(draft.message.trim());
      }
      if (draft.message?.trim() && (draft.language === "or" || draft.language === "or-en")) {
        setOdiaMessage(draft.message.trim());
      }
      if (Array.isArray(draft.targetVillageIds) && draft.targetVillageIds.length > 0) {
        setAffectedVillagesText(draft.targetVillageIds.join(", "));
      }
      if (plan?.planId) {
        setSourcePlanId(plan.planId);
      }

      setFeedback({
        tone: "success",
        text: "Imported AI Commander alert draft for officer review. Edit and approve before publishing.",
      });
    } catch {
      setFeedback({
        tone: "critical",
        text: "Failed to fetch AI Commander draft.",
      });
    } finally {
      setImportingDraft(false);
    }
  };

  const handlePublishAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoData) {
      setFeedback({
        tone: "warning",
        text: "Demo Mode active: publishing public village safety alerts requires a signed-in Officer account.",
      });
      return;
    }

    setPublishing(true);
    setFeedback(null);
    try {
      const affectedVillages = parseVillageList(affectedVillagesText);
      const hoursNum = expiryHours ? Number(expiryHours) : 0;
      const expiryIso =
        hoursNum > 0
          ? new Date(Date.now() + hoursNum * 3_600_000).toISOString()
          : undefined;

      const res = await fetch(API_ENDPOINTS.alerts.list, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(selectedIncidentId ? { incidentId: selectedIncidentId } : {}),
          title: title.trim(),
          message: message.trim(),
          ...(odiaTitle.trim() ? { odiaTitle: odiaTitle.trim() } : {}),
          ...(odiaMessage.trim() ? { odiaMessage: odiaMessage.trim() } : {}),
          affectedLocality: affectedLocality.trim(),
          ...(affectedVillages.length > 0 ? { affectedVillages } : {}),
          ...(expiryIso ? { expiryIso } : {}),
          ...(sourcePlanId.trim() ? { sourcePlanId: sourcePlanId.trim() } : {}),
          severity,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;

      if (!res.ok) {
        setFeedback({
          tone: "critical",
          text: data?.message ?? "Failed to publish safety alert.",
        });
        return;
      }

      setFeedback({
        tone: "success",
        text: "Officer-approved safety alert saved and broadcasted to citizen rooms.",
      });
      await loadAlerts();
    } catch (err) {
      setFeedback({
        tone: "critical",
        text:
          err instanceof Error
            ? err.message
            : "Network error while publishing safety alert.",
      });
    } finally {
      setPublishing(false);
    }
  };

  const openEditAlert = (alert: PublishedAlertDto) => {
    setEditingAlertId(alert.id);
    setEditTitle(alert.title);
    setEditMessage(alert.summary);
    setEditOdiaTitle(alert.odiaTitle ?? "");
    setEditOdiaMessage(alert.odiaMessage ?? "");
    setEditVillagesText((alert.affectedVillages ?? []).join(", "));
  };

  const handleSaveAlertUpdate = async (alertId: string) => {
    setSavingPatchId(alertId);
    setFeedback(null);
    try {
      const affectedVillages = parseVillageList(editVillagesText);
      const res = await fetch(API_ENDPOINTS.alerts.list, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          alertId,
          title: editTitle.trim(),
          message: editMessage.trim(),
          odiaTitle: editOdiaTitle.trim(),
          odiaMessage: editOdiaMessage.trim(),
          ...(affectedVillages.length > 0 ? { affectedVillages } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;
      if (!res.ok || !data?.success) {
        setFeedback({
          tone: "critical",
          text: data?.message ?? "Failed to update advisory.",
        });
        return;
      }
      setEditingAlertId(null);
      setFeedback({
        tone: "success",
        text: "Safety alert updated and broadcasted to citizen devices.",
      });
      await loadAlerts();
    } finally {
      setSavingPatchId(null);
    }
  };

  const handleCancelAlert = async (alertId: string) => {
    setSavingPatchId(alertId);
    setFeedback(null);
    try {
      const res = await fetch(API_ENDPOINTS.alerts.list, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          alertId,
          status: "CANCELLED",
          cancelledReason: "All-clear issued by Forest Officer.",
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;
      if (!res.ok || !data?.success) {
        setFeedback({
          tone: "critical",
          text: data?.message ?? "Failed to cancel safety alert.",
        });
        return;
      }
      setFeedback({
        tone: "success",
        text: "Advisory marked All-Clear / Cancelled and broadcasted.",
      });
      await loadAlerts();
    } finally {
      setSavingPatchId(null);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Forest Officer · Public Safety Broadcasts
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Village Safety Alerts
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Draft, approve, and broadcast public-safe advisories to nearby
            communities without exposing exact wildlife or responder
            coordinates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDemoData && (
            <SampleDataNotice label="Demo Mode · Live alert broadcast disabled" />
          )}
          <StatusBadge
            tone={realtime.socketState === "connected" ? "success" : "neutral"}
            showDot
          >
            {realtime.socketState === "connected"
              ? "Alert Broadcast Live"
              : `Status: ${realtime.socketState}`}
          </StatusBadge>
          {!isDemoData && (
            <button
              type="button"
              onClick={() => void loadAlerts()}
              className="gs-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh Alerts
            </button>
          )}
        </div>
      </header>

      <SurfaceCard elevation="raised" padding="md">
        <form onSubmit={(e) => void handlePublishAlert(e)} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-foreground">
                Approve &amp; Publish Citizen Safety Advisory
              </h2>
            </div>

            <button
              type="button"
              disabled={importingDraft}
              onClick={() => void handleImportCommanderDraft()}
              className="gs-btn-secondary inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>
                {importingDraft
                  ? "Importing Draft..."
                  : "Import AI Commander Draft"}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <label className="text-[12px] text-text-secondary">
              Link to verified incident (optional)
              <select
                value={selectedIncidentId}
                onChange={(e) => handleSelectIncident(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              >
                <option value="">Standalone regional advisory</option>
                {verifiedIncidents.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.title} · {inc.generalLocation}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-[12px] text-text-secondary">
              Affected village / buffer area
              <input
                type="text"
                required
                minLength={2}
                value={affectedLocality}
                onChange={(e) => setAffectedLocality(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              />
            </label>

            <label className="text-[12px] text-text-secondary">
              Advisory severity
              <select
                value={severity}
                onChange={(e) =>
                  setSeverity(e.target.value as "advisory" | "warning" | "urgent")
                }
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              >
                <option value="advisory">Advisory</option>
                <option value="warning">Warning</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>

            <label className="text-[12px] text-text-secondary">
              Expiry window
              <select
                value={expiryHours}
                onChange={(e) => setExpiryHours(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              >
                <option value="">No expiry (until cleared)</option>
                <option value="4">4 hours</option>
                <option value="12">12 hours</option>
                <option value="24">24 hours</option>
                <option value="48">48 hours</option>
              </select>
            </label>
          </div>

          <label className="block text-[12px] text-text-secondary">
            Affected villages (comma-separated, optional)
            <input
              type="text"
              value={affectedVillagesText}
              onChange={(e) => setAffectedVillagesText(e.target.value)}
              placeholder="e.g. Chandaka, Mendhasal, Barang Buffer"
              className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="block text-[12px] text-text-secondary">
              Alert headline (English)
              <input
                type="text"
                required
                minLength={5}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              />
            </label>

            <label className="block text-[12px] text-text-secondary">
              Odia headline / ଓଡ଼ିଆ ଶିରୋନାମା (optional)
              <input
                type="text"
                value={odiaTitle}
                onChange={(e) => setOdiaTitle(e.target.value)}
                placeholder="e.g. ହାତୀ ଗତିବିଧି ସୁରକ୍ଷା ସତର୍କତା"
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="block text-[12px] text-text-secondary">
              Public-safe safety guidance (English — coordinates are redacted)
              <textarea
                required
                minLength={10}
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="gs-surface-recessed mt-1 w-full rounded-xl px-3 py-2 text-[13px] text-foreground"
              />
            </label>

            <label className="block text-[12px] text-text-secondary">
              Odia safety guidance / ଓଡ଼ିଆ ସନ୍ଦେଶ (optional)
              <textarea
                rows={3}
                value={odiaMessage}
                onChange={(e) => setOdiaMessage(e.target.value)}
                placeholder="e.g. ସନ୍ଧ୍ୟା ପରେ ଜଙ୍ଗଲ ଧାରକୁ ଯାଆନ୍ତୁ ନାହିଁ ଏବଂ ନିରାପଦ ସ୍ଥାନରେ ରୁହନ୍ତୁ।"
                className="gs-surface-recessed mt-1 w-full rounded-xl px-3 py-2 text-[13px] text-foreground"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={publishing}
              className="gs-btn-primary inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {publishing ? "Publishing..." : "Approve & Publish Alert"}
            </button>

            {feedback ? (
              <div
                role="status"
                className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${
                  feedback.tone === "success"
                    ? "text-success"
                    : feedback.tone === "critical"
                      ? "text-danger"
                      : "text-warning"
                }`}
              >
                {feedback.tone === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{feedback.text}</span>
              </div>
            ) : null}
          </div>
        </form>
      </SurfaceCard>

      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-foreground">
            Active Public Citizen Advisories ({effectiveAlerts.length})
          </h2>
        </div>

        {isDemoData ? (
          <p className="text-[13px] text-text-secondary">
            Live citizen advisories are displayed for signed-in officers. Switch to Citizen Demo preview to inspect sample community safety advisories.
          </p>
        ) : effectiveLoading ? (
          <p className="text-[13px] text-text-secondary">Loading advisories...</p>
        ) : effectiveError ? (
          <div className="gs-surface-soft rounded-xl p-3.5 space-y-2">
            <p className="text-[13px] font-medium text-foreground">
              Unable to load published alerts
            </p>
            <p className="text-[12px] text-text-secondary">{effectiveError}</p>
            <button
              type="button"
              onClick={() => void loadAlerts()}
              className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
            >
              Retry
            </button>
          </div>
        ) : effectiveAlerts.length === 0 ? (
          <p className="text-[13px] text-text-secondary">
            No published advisories yet. Verify a sighting or publish a buffer
            alert above.
          </p>
        ) : (
          <div className="space-y-3">
            {effectiveAlerts.map((alert) => {
              const isEditing = editingAlertId === alert.id;
              const isSaving = savingPatchId === alert.id;
              return (
                <div
                  key={alert.id}
                  className="rounded-xl border border-border bg-surface-secondary/40 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-foreground">
                      {alert.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge
                        tone={
                          alert.severity === "HIGH"
                            ? "critical"
                            : alert.severity === "RESOLVED"
                              ? "success"
                              : "warning"
                        }
                      >
                        {alert.severity}
                      </StatusBadge>
                      {alert.status === "CANCELLED" && (
                        <StatusBadge tone="neutral">All-Clear / Cancelled</StatusBadge>
                      )}
                      {alert.expiryIso && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          Exp:{" "}
                          {new Date(alert.expiryIso).toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      )}
                      <span className="text-[11px] text-text-muted">
                        {alert.publishedAtLabel}
                      </span>
                    </div>
                  </div>

                  {alert.odiaTitle && (
                    <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
                      <Languages className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <span>{alert.odiaTitle}</span>
                    </p>
                  )}

                  <p className="text-[12px] font-medium text-primary">
                    Area: {alert.affectedLocality}
                    {alert.affectedVillages && alert.affectedVillages.length > 0
                      ? ` · Villages: ${alert.affectedVillages.join(", ")}`
                      : ""}
                  </p>

                  <p className="text-[13px] text-text-secondary">{alert.summary}</p>
                  {alert.odiaMessage && (
                    <p className="rounded-lg border border-border-subtle bg-surface px-3 py-1.5 text-[12px] text-text-secondary">
                      {alert.odiaMessage}
                    </p>
                  )}

                  {/* Citizen Acknowledgement Telemetry */}
                  {alert.ackStats && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-2 text-[11px]">
                      <span className="font-semibold text-text-muted">
                        Citizen Responses:
                      </span>
                      <span className="rounded-lg border border-border bg-surface px-2 py-0.5 font-mono text-foreground gs-tabular">
                        Received: {alert.ackStats.received}
                      </span>
                      <span className="rounded-lg border border-[#CADCCA] bg-primary-soft px-2 py-0.5 font-mono text-primary gs-tabular">
                        Understood: {alert.ackStats.understood}
                      </span>
                      <span
                        className={`rounded-lg border px-2 py-0.5 font-mono gs-tabular ${
                          alert.ackStats.needAssistance > 0
                            ? "border-[#ECCACA] bg-[#F9EAEA] text-danger font-semibold"
                            : "border-border bg-surface text-text-secondary"
                        }`}
                      >
                        Need Assistance: {alert.ackStats.needAssistance}
                      </span>
                      <span className="text-text-muted font-mono gs-tabular">
                        Total: {alert.ackStats.total}
                      </span>
                    </div>
                  )}

                  {/* Edit / Cancel Controls */}
                  {!isEditing ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => openEditAlert(alert)}
                        className="gs-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium disabled:opacity-60"
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                        <span>Edit / Send Update</span>
                      </button>

                      {alert.status !== "CANCELLED" && alert.isActive && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => void handleCancelAlert(alert.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#C5DFCF] bg-[#E6F2EB] px-2.5 py-1 text-[11px] font-medium text-[#226644] hover:bg-[#D8EBDF] disabled:opacity-60"
                        >
                          <XCircle className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {isSaving ? "Updating..." : "Cancel / All-Clear"}
                          </span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-border bg-surface p-3 space-y-2.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="English headline"
                          className="gs-surface-recessed h-8 rounded-lg px-2.5 text-[12px] text-foreground"
                        />
                        <input
                          type="text"
                          value={editOdiaTitle}
                          onChange={(e) => setEditOdiaTitle(e.target.value)}
                          placeholder="Odia headline (optional)"
                          className="gs-surface-recessed h-8 rounded-lg px-2.5 text-[12px] text-foreground"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <textarea
                          rows={2}
                          value={editMessage}
                          onChange={(e) => setEditMessage(e.target.value)}
                          placeholder="English message"
                          className="gs-surface-recessed rounded-lg px-2.5 py-1.5 text-[12px] text-foreground"
                        />
                        <textarea
                          rows={2}
                          value={editOdiaMessage}
                          onChange={(e) => setEditOdiaMessage(e.target.value)}
                          placeholder="Odia message (optional)"
                          className="gs-surface-recessed rounded-lg px-2.5 py-1.5 text-[12px] text-foreground"
                        />
                      </div>
                      <input
                        type="text"
                        value={editVillagesText}
                        onChange={(e) => setEditVillagesText(e.target.value)}
                        placeholder="Affected villages (comma-separated)"
                        className="gs-surface-recessed h-8 w-full rounded-lg px-2.5 text-[12px] text-foreground"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => void handleSaveAlertUpdate(alert.id)}
                          className="gs-btn-primary rounded-lg px-3 py-1 text-[11px] font-medium disabled:opacity-60"
                        >
                          {isSaving ? "Saving..." : "Save & Broadcast Update"}
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => setEditingAlertId(null)}
                          className="gs-btn-secondary rounded-lg px-3 py-1 text-[11px] font-medium"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
