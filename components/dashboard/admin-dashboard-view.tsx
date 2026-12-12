"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Settings, Trees, Users } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { useRealtime } from "@/providers/realtime-provider";

type AdminSummaryResponse = {
  users?: Array<{
    id: string;
    role: string;
    isActive: boolean;
  }>;
  systemHealth?: {
    database: string;
    geminiConfigured: boolean;
    realtime?: {
      reachable: boolean;
      status: string;
    };
  };
};

export function AdminDashboardView() {
  const realtime = useRealtime();
  const [summary, setSummary] = useState<AdminSummaryResponse | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(API_ENDPOINTS.admin.users, {
      credentials: "include",
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AdminSummaryResponse | null) => {
        if (!active || !data) return;
        setSummary(data);
      })
      .catch(() => {
        // Admin summary optional on initial fallback render
      });
    return () => {
      active = false;
    };
  }, []);

  const totalUsers = summary?.users?.length ?? 0;
  const activeUsers = summary?.users?.filter((u) => u.isActive).length ?? 0;
  const responderCount =
    summary?.users?.filter((u) => u.role === "RESPONDER").length ?? 0;
  const realtimeHealthy = Boolean(summary?.systemHealth?.realtime?.reachable);

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Platform Governance · Central Command
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            Administration Overview
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Monitor provisioned officer, responder, and citizen accounts,
            Odisha corridor geofence operations, and real-time subsystem health.
          </p>
        </div>
        <StatusBadge
          tone={
            summary?.systemHealth?.database === "connected" ? "success" : "info"
          }
          showDot
        >
          {summary?.systemHealth?.database === "connected"
            ? "Live Supabase + Realtime Diagnostics"
            : "Connecting Diagnostics..."}
        </StatusBadge>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              Personnel &amp; Roles
            </span>
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="text-[22px] font-semibold text-foreground">
            {summary ? `${activeUsers} / ${totalUsers} active` : "Loading..."}
          </p>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            Registered accounts in Supabase ({responderCount} field responder
            units provisioned).
          </p>
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover"
          >
            <span>Open user management</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </SurfaceCard>

        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              Operational Division
            </span>
            <Trees className="h-4 w-4 text-olive" aria-hidden="true" />
          </div>
          <p className="text-[22px] font-semibold text-foreground">
            Odisha Forest Division
          </p>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            PostGIS WGS84 geofences, village buffers, and Socket.IO room
            isolation active ({realtime.socketState}).
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="inline-block text-[12px] text-text-muted">
              Realtime server:{" "}
              {realtimeHealthy ? "Connected (port 4000)" : "Standby"}
            </span>
            <Link
              href="/admin/areas"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover"
            >
              <span>Open operational areas</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </SurfaceCard>

        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              System Diagnostics &amp; Policies
            </span>
            <Settings className="h-4 w-4 text-text-secondary" aria-hidden="true" />
          </div>
          <p className="text-[22px] font-semibold text-foreground">
            {summary?.systemHealth?.geminiConfigured
              ? "All Engines Ready"
              : "DB + Realtime Ready"}
          </p>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            Inspect Next.js DB health, Member 3 Redis/PostGIS readiness, and
            Gemini AI Commander configuration.
          </p>
          <Link
            href="/admin/settings"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover"
          >
            <span>Open system diagnostics</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </SurfaceCard>
      </div>
    </div>
  );
}
