"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Radio,
  RefreshCw,
  Send,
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
  publishedAtLabel: string;
  publishedAtIso: string;
  title: string;
  summary: string;
  guidanceSteps: string[];
  isActive: boolean;
};

export function OfficerAlertsView() {
  const { incidents, isDemoData } = useOperations();
  const realtime = useRealtime();

  const [alerts, setAlerts] = useState<PublishedAlertDto[]>([]);
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isDemoData);
  const [publishing, setPublishing] = useState(false);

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
  const [affectedLocality, setAffectedLocality] = useState(
    "Chandaka Buffer, Khordha",
  );
  const [severity, setSeverity] = useState<"advisory" | "warning" | "urgent">(
    "warning",
  );
  const [message, setMessage] = useState(
    "Forest patrol teams verified elephant movement near settlement corridors. Stay indoors after dusk, secure livestock, and keep forest access roads clear for response vehicles.",
  );
  const [feedback, setFeedback] = useState<{
    tone: "success" | "warning" | "critical";
    text: string;
  } | null>(null);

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

  const handlePublishAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoData) {
      setFeedback({
        tone: "warning",
        text: "Demo Mode active: publishing public village safety alerts requires an authenticated PostgreSQL Officer session.",
      });
      return;
    }

    setPublishing(true);
    setFeedback(null);
    try {
      const res = await fetch(API_ENDPOINTS.alerts.list, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(selectedIncidentId ? { incidentId: selectedIncidentId } : {}),
          title: title.trim(),
          message: message.trim(),
          affectedLocality: affectedLocality.trim(),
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
            Socket.IO: {realtime.socketState}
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
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Approve &amp; Publish Citizen Safety Advisory
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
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
          </div>

          <label className="block text-[12px] text-text-secondary">
            Alert headline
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
            Public-safe safety guidance (coordinates are redacted)
            <textarea
              required
              minLength={10}
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="gs-surface-recessed mt-1 w-full rounded-xl px-3 py-2 text-[13px] text-foreground"
            />
          </label>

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
            Live citizen advisories are queried from PostgreSQL in authenticated
            deployments. Switch to Citizen Demo preview to inspect sample
            community safety advisories.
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
            {effectiveAlerts.map((alert) => (
              <div
                key={alert.id}
                className="rounded-lg border border-border bg-surface-secondary/40 p-3.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[14px] font-semibold text-foreground">
                    {alert.title}
                  </span>
                  <div className="flex items-center gap-2">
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
                    <span className="text-[11px] text-text-muted">
                      {alert.publishedAtLabel}
                    </span>
                  </div>
                </div>
                <p className="text-[12px] font-medium text-primary">
                  Area: {alert.affectedLocality}
                </p>
                <p className="text-[13px] text-text-secondary">{alert.summary}</p>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
