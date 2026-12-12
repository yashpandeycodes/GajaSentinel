"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, Database, Radio, RefreshCw, Sparkles } from "lucide-react";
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

export function AdminSettingsView() {
  const { session } = useAuth();
  const realtime = useRealtime();
  const isDemo = Boolean(session?.isDemo);
  const [health, setHealth] = useState<HealthSnapshot>({});
  const [loading, setLoading] = useState(true);

  const fetchHealthData = useCallback(async (): Promise<HealthSnapshot> => {
    const [apiRes, adminRes] = await Promise.all([
      fetch("/api/v1/health", { cache: "no-store" }),
      fetch(API_ENDPOINTS.admin.users, {
        credentials: "include",
        cache: "no-store",
      }),
    ]);

    const apiHealth = (await apiRes.json().catch(() => undefined)) as
      | HealthSnapshot["apiHealth"]
      | undefined;
    const adminJson = (await adminRes.json().catch(() => null)) as {
      systemHealth?: HealthSnapshot["systemHealth"];
    } | null;

    return {
      apiHealth,
      systemHealth: adminJson?.systemHealth,
    };
  }, []);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    try {
      setHealth(await fetchHealthData());
    } finally {
      setLoading(false);
    }
  }, [fetchHealthData]);

  useEffect(() => {
    let active = true;
    void fetchHealthData().then((snapshot) => {
      if (!active) return;
      setHealth(snapshot);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchHealthData]);

  const rt = health.systemHealth?.realtime;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Super Admin · Subsystem Health &amp; Configuration
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            System Settings &amp; Health
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Live readiness diagnostics across Member 2 Next.js + Supabase DB,
            Member 3 Socket.IO + Redis + PostGIS, and Member 4 Gemini AI
            Commander.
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
        <SampleDataNotice label="Demo Mode · Admin DB diagnostics (/api/v1/admin/users) require an authenticated backend Admin cookie; policy defaults below are read-only." />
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
            PostGIS: {rt?.postgres?.postgisVersion ?? "Start with npm run realtime:dev"}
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

      <SurfaceCard elevation="soft" padding="md" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <span className="text-[13px] font-semibold text-foreground">
              Privacy &amp; Safety Policies Enforced
            </span>
          </div>
          <StatusBadge tone="neutral">Read-only system defaults</StatusBadge>
        </div>
        <ul className="list-disc pl-5 text-[12px] text-text-secondary space-y-1">
          <li>
            Citizen safety alerts redact exact GPS coordinates before public
            delivery.
          </li>
          <li>
            Responder live telemetry is consent-gated and restricted to
            authenticated division personnel.
          </li>
          <li>
            AI recommendations and geospatial reassessments require Forest
            Officer approval prior to team dispatch.
          </li>
        </ul>
        <p className="text-[11px] text-text-muted pt-1">
          Editable system-wide configuration overrides are currently unavailable
          because no backend admin settings persistence endpoint exists yet.
        </p>
      </SurfaceCard>
    </div>
  );
}
