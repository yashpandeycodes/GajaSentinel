"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Database,
  Radio,
  RefreshCw,
  Save,
  Send,
  Sparkles,
} from "lucide-react";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { useRealtime } from "@/providers/realtime-provider";

type HealthSnapshot = {
  apiHealth?: {
    success?: boolean;
    service?: string;
    database?: string;
    timestamp?: string;
  };
  systemHealth?: {
    database: string;
    geminiConfigured: boolean;
    checkedAt: string;
    realtime: {
      reachable: boolean;
      status: string;
      redis?: {
        connected?: boolean;
        degraded?: boolean;
      };
      postgres?: {
        connected?: boolean;
        postgisVersion?: string;
      };
    };
  };
};

type OperationalSettings = {
  defaultVillageBufferMeters: number;
  gpsStaleThresholdSeconds: number;
  clusterWindowMinutes: number;
  autoAlertSeverityThreshold: "HIGH" | "CRITICAL" | "MANUAL_ONLY";
  redactCitizenCoordinates: boolean;
  requireOfficerApprovalForDispatch: boolean;
  citizenAcknowledgementRequired: boolean;
  updatedAt?: string;
  updatedBy?: string;
};

const DEFAULT_SETTINGS: OperationalSettings = {
  defaultVillageBufferMeters: 5000,
  gpsStaleThresholdSeconds: 90,
  clusterWindowMinutes: 120,
  autoAlertSeverityThreshold: "HIGH",
  redactCitizenCoordinates: true,
  requireOfficerApprovalForDispatch: true,
  citizenAcknowledgementRequired: true,
};

export function AdminSettingsView() {
  const { session } = useAuth();
  const realtime = useRealtime();
  const isDemo = Boolean(session?.isDemo);

  const [health, setHealth] = useState<HealthSnapshot>({});
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<OperationalSettings>(DEFAULT_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);

  const [alertLocality, setAlertLocality] = useState("Similipal Buffer · Sector A");
  const [alertSeverity, setAlertSeverity] = useState<"advisory" | "warning" | "urgent">("warning");
  const [alertTitle, setAlertTitle] = useState("");
  const [alertMessage, setAlertMessage] = useState("");
  const [publishingAlert, setPublishingAlert] = useState(false);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);

  const fetchAllData = useCallback(async () => {
    const [apiRes, adminRes, settingsRes, aiHealthRes] = await Promise.all([
      fetch("/api/v1/health", { cache: "no-store" }),
      fetch(API_ENDPOINTS.admin.users, {
        credentials: "include",
        cache: "no-store",
      }),
      fetch(API_ENDPOINTS.admin.settings, {
        credentials: "include",
        cache: "no-store",
      }),
      fetch("/api/v1/ai/health", {
        credentials: "include",
        cache: "no-store",
      }).catch(() => null),
    ]);

    const apiHealth = (await apiRes.json().catch(() => undefined)) as
      | HealthSnapshot["apiHealth"]
      | undefined;
    const adminJson = (await adminRes.json().catch(() => null)) as {
      systemHealth?: HealthSnapshot["systemHealth"];
    } | null;
    const settingsJson = (await settingsRes.json().catch(() => null)) as {
      settings?: OperationalSettings;
    } | null;
    const aiHealthJson = aiHealthRes
      ? ((await aiHealthRes.json().catch(() => null)) as {
          success?: boolean;
          data?: { model?: string; providerReachable?: boolean };
        } | null)
      : null;

    return {
      health: {
        apiHealth,
        systemHealth: adminJson?.systemHealth
          ? {
              ...adminJson.systemHealth,
              geminiConfigured:
                adminJson.systemHealth.geminiConfigured ||
                Boolean(aiHealthJson?.data?.providerReachable),
            }
          : adminJson?.systemHealth,
      },
      settings: settingsJson?.settings,
    };
  }, []);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchAllData();
      setHealth(result.health);
      if (result.settings) {
        setSettings(result.settings);
      }
    } finally {
      setLoading(false);
    }
  }, [fetchAllData]);

  useEffect(() => {
    let active = true;
    void fetchAllData().then((result) => {
      if (!active) return;
      setHealth(result.health);
      if (result.settings) {
        setSettings(result.settings);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchAllData]);

  const handleSaveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDemo) return;
    setSavingSettings(true);
    setSettingsMessage(null);
    try {
      const res = await fetch(API_ENDPOINTS.admin.settings, {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          defaultVillageBufferMeters: Number(settings.defaultVillageBufferMeters),
          gpsStaleThresholdSeconds: Number(settings.gpsStaleThresholdSeconds),
          clusterWindowMinutes: Number(settings.clusterWindowMinutes),
          autoAlertSeverityThreshold: settings.autoAlertSeverityThreshold,
          redactCitizenCoordinates: settings.redactCitizenCoordinates,
          requireOfficerApprovalForDispatch:
            settings.requireOfficerApprovalForDispatch,
          citizenAcknowledgementRequired:
            settings.citizenAcknowledgementRequired,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
        settings?: OperationalSettings;
      } | null;
      if (res.ok && data?.settings) {
        setSettings(data.settings);
        setSettingsMessage("Operational policy overrides saved to PostgreSQL.");
      } else {
        setSettingsMessage(data?.message ?? "Failed to save settings.");
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleBroadcastAlert = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDemo) return;
    setPublishingAlert(true);
    setAlertFeedback(null);
    try {
      const res = await fetch(API_ENDPOINTS.alerts.list, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          affectedLocality: alertLocality,
          severity: alertSeverity,
          title: alertTitle,
          message: alertMessage,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;
      if (res.ok && data?.success) {
        setAlertFeedback("System community alert published to active citizens.");
        setAlertTitle("");
        setAlertMessage("");
      } else {
        setAlertFeedback(data?.message ?? "Failed to broadcast alert.");
      }
    } finally {
      setPublishingAlert(false);
    }
  };

  const rt = health.systemHealth?.realtime;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Super Admin · Alerts &amp; Operational Configuration
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            System Settings &amp; Health
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Configure operational thresholds, broadcast system-wide safety
            alerts, and inspect live health across Supabase, Redis, PostGIS, and
            Gemini AI Commander.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadHealth()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-foreground hover:bg-surface-secondary"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Check Diagnostics
        </button>
      </header>

      {isDemo && (
        <SampleDataNotice label="Demo Mode · Saving operational settings (/api/v1/admin/settings) and broadcasting system alerts require an authenticated backend Admin session." />
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SurfaceCard elevation="raised" padding="md" className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="text-[14px] font-semibold text-foreground">
                Next.js + Supabase DB
              </span>
            </div>
            <StatusBadge
              tone={health.apiHealth?.success ? "success" : "warning"}
            >
              {health.apiHealth?.database ?? (loading ? "Checking" : "Unknown")}
            </StatusBadge>
          </div>
          <p className="text-[12px] text-text-secondary">
            Service: {health.apiHealth?.service ?? "GAJASENTINEL Backend"}
          </p>
          {health.apiHealth?.timestamp ? (
            <p className="text-[11px] text-text-muted">
              Checked {new Date(health.apiHealth.timestamp).toLocaleTimeString()}
            </p>
          ) : null}
        </SurfaceCard>

        <SurfaceCard elevation="raised" padding="md" className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="text-[14px] font-semibold text-foreground">
                Member 3 Realtime &amp; Geo
              </span>
            </div>
            <StatusBadge
              tone={
                rt?.reachable && rt.status === "ready"
                  ? "success"
                  : rt?.reachable
                    ? "warning"
                    : "critical"
              }
            >
              {rt?.status ?? (loading ? "Checking" : "Offline")}
            </StatusBadge>
          </div>
          <p className="text-[12px] text-text-secondary">
            Browser Socket.IO: {realtime.socketState} · Redis:{" "}
            {rt?.redis?.connected ? "Connected" : "Unavailable"}
          </p>
          <p className="text-[11px] text-text-muted">
            PostGIS: {rt?.postgres?.postgisVersion ?? "Standalone mode"}
          </p>
        </SurfaceCard>

        <SurfaceCard elevation="raised" padding="md" className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="text-[14px] font-semibold text-foreground">
                Member 4 AI Commander
              </span>
            </div>
            <StatusBadge
              tone={
                health.systemHealth?.geminiConfigured ? "success" : "warning"
              }
            >
              {health.systemHealth?.geminiConfigured
                ? "GEMINI_API_KEY Set"
                : "API Key Missing"}
            </StatusBadge>
          </div>
          <p className="text-[12px] text-text-secondary">
            Advisory planning endpoints require explicit Forest Officer approval
            before dispatch.
          </p>
        </SurfaceCard>
      </div>

      {/* Editable Operational Policy Configuration */}
      <SurfaceCard elevation="raised" padding="md">
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-foreground">
                Operational Policy &amp; Geospatial Thresholds
              </h2>
            </div>
            <StatusBadge tone="info">PostgreSQL Persisted</StatusBadge>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-[12px] text-text-secondary">
              Default Village Buffer (meters)
              <input
                type="number"
                min={500}
                max={50000}
                value={settings.defaultVillageBufferMeters}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    defaultVillageBufferMeters: Number(e.target.value),
                  }))
                }
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
              />
            </label>

            <label className="text-[12px] text-text-secondary">
              GPS Stale Threshold (seconds)
              <input
                type="number"
                min={30}
                max={3600}
                value={settings.gpsStaleThresholdSeconds}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    gpsStaleThresholdSeconds: Number(e.target.value),
                  }))
                }
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
              />
            </label>

            <label className="text-[12px] text-text-secondary">
              Spatial Cluster Window (minutes)
              <input
                type="number"
                min={15}
                max={1440}
                value={settings.clusterWindowMinutes}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    clusterWindowMinutes: Number(e.target.value),
                  }))
                }
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
              />
            </label>

            <label className="text-[12px] text-text-secondary">
              Alert Escalation Policy
              <select
                value={settings.autoAlertSeverityThreshold}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    autoAlertSeverityThreshold: e.target
                      .value as OperationalSettings["autoAlertSeverityThreshold"],
                  }))
                }
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              >
                <option value="HIGH">Escalate HIGH &amp; CRITICAL</option>
                <option value="CRITICAL">Escalate CRITICAL only</option>
                <option value="MANUAL_ONLY">Manual approval only</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-[12px] text-foreground">
            <label className="gs-surface-soft flex items-center gap-2.5 rounded-xl px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.redactCitizenCoordinates}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    redactCitizenCoordinates: e.target.checked,
                  }))
                }
              />
              <span>Redact raw wildlife coordinates on public alerts</span>
            </label>

            <label className="gs-surface-soft flex items-center gap-2.5 rounded-xl px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.requireOfficerApprovalForDispatch}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    requireOfficerApprovalForDispatch: e.target.checked,
                  }))
                }
              />
              <span>Require human approval before AI dispatch</span>
            </label>

            <label className="gs-surface-soft flex items-center gap-2.5 rounded-xl px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.citizenAcknowledgementRequired}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    citizenAcknowledgementRequired: e.target.checked,
                  }))
                }
              />
              <span>Track citizen receipt confirmations on alerts</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12px] text-text-secondary">
              {settingsMessage ??
                (settings.updatedBy
                  ? `Last updated by ${settings.updatedBy}`
                  : "Using active division policy defaults.")}
            </span>
            <button
              type="submit"
              disabled={savingSettings || isDemo}
              className="gs-btn-primary inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {savingSettings ? "Saving..." : "Save Operational Settings"}
            </button>
          </div>
        </form>
      </SurfaceCard>

      {/* Admin Community Alert Configuration & Broadcast */}
      <SurfaceCard elevation="raised" padding="md">
        <form onSubmit={handleBroadcastAlert} className="space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Configure &amp; Issue System Community Alert
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-[12px] text-text-secondary sm:col-span-2">
              Alert Title
              <input
                type="text"
                required
                minLength={5}
                value={alertTitle}
                onChange={(e) => setAlertTitle(e.target.value)}
                placeholder="e.g., Night Corridor Movement Advisory — Similipal North"
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
              />
            </label>

            <label className="text-[12px] text-text-secondary">
              Severity
              <select
                value={alertSeverity}
                onChange={(e) =>
                  setAlertSeverity(
                    e.target.value as "advisory" | "warning" | "urgent",
                  )
                }
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              >
                <option value="advisory">Advisory</option>
                <option value="warning">Warning (High)</option>
                <option value="urgent">Urgent (High Priority)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-[12px] text-text-secondary">
              Affected Locality / Buffer
              <input
                type="text"
                required
                minLength={2}
                value={alertLocality}
                onChange={(e) => setAlertLocality(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
              />
            </label>

            <label className="text-[12px] text-text-secondary sm:col-span-2">
              Citizen Safety Message
              <input
                type="text"
                required
                minLength={10}
                value={alertMessage}
                onChange={(e) => setAlertMessage(e.target.value)}
                placeholder="Advise residents to remain indoors after dusk and avoid forest tracks."
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12px] text-text-secondary">
              {alertFeedback ??
                "Alerts redact raw GPS coordinates before reaching citizen devices."}
            </span>
            <button
              type="submit"
              disabled={publishingAlert || isDemo}
              className="gs-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {publishingAlert ? "Broadcasting..." : "Publish Community Alert"}
            </button>
          </div>
        </form>
      </SurfaceCard>
    </div>
  );
}
