"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  ClipboardList,
  Settings,
  ShieldCheck,
  Trees,
  Users,
} from "lucide-react";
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

type AdminOverviewResponse = {
  success?: boolean;
  analytics?: {
    users: { total: number; active: number; byRole: Record<string, number> };
    reports: { total: number; pendingVerification: number };
    incidents: { total: number; active: number; critical: number; resolved: number };
    assignments: {
      total: number;
      active: number;
      completed: number;
      rejected: number;
    };
    ai: {
      totalAnalyses: number;
      commanderPlansCount: number;
      recentOperationAuditsCount: number;
    };
    alerts: { deliveries: number; confirmations: number };
  };
  audits?: {
    assignments: Array<{
      id: string;
      status: string;
      instructions?: string | null;
      createdAt: string;
      acceptedAt?: string | null;
      completedAt?: string | null;
      incident: {
        id: string;
        title: string;
        village?: string | null;
        riskLevel: string;
        status: string;
      };
      responder: {
        id: string;
        division?: string | null;
        designation?: string | null;
        user: { name: string; email: string };
      };
      assignedBy: { id: string; name: string; role: string };
    }>;
    commanderPlans: Array<{
      planId: string;
      incidentId: string;
      divisionId: string;
      approvalStatus: string;
      modelName: string;
      priority: string;
      situationSummary: string;
      createdAt: string;
    }>;
    persistedAnalyses: Array<{
      id: string;
      reportId: string;
      modelName?: string | null;
      status: string;
      confidence?: number | null;
      riskLevel?: string | null;
      summary?: string | null;
      requiresHumanVerification?: boolean;
      createdAt: string;
    }>;
    operationAudits: Array<{
      auditId: string;
      operation: string;
      status: string;
      model: string;
      processingTime: number;
      success: boolean;
      createdAt: string;
    }>;
    governanceAudits?: Array<{
      id: string;
      category: string;
      actorName: string | null;
      action: string;
      targetId: string | null;
      createdAt: string;
    }>;
  };
};

export function AdminDashboardView() {
  const realtime = useRealtime();
  const [summary, setSummary] = useState<AdminSummaryResponse | null>(null);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [auditTab, setAuditTab] = useState<"assignments" | "ai" | "governance">("assignments");
  const [auditSearch, setAuditSearch] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch(API_ENDPOINTS.admin.users, {
        credentials: "include",
        cache: "no-store",
      }).then((res) => (res.ok ? res.json() : null)),
      fetch(API_ENDPOINTS.admin.overview, {
        credentials: "include",
        cache: "no-store",
      }).then((res) => (res.ok ? res.json() : null)),
    ])
      .then(([usersData, overviewData]) => {
        if (!active) return;
        if (usersData) setSummary(usersData as AdminSummaryResponse);
        if (overviewData) setOverview(overviewData as AdminOverviewResponse);
      })
      .catch(() => {
        // Admin telemetry optional during offline fallback
      });
    return () => {
      active = false;
    };
  }, []);

  const totalUsers = overview?.analytics?.users.total ?? summary?.users?.length ?? 0;
  const activeUsers =
    overview?.analytics?.users.active ??
    summary?.users?.filter((u) => u.isActive).length ??
    0;
  const responderCount =
    overview?.analytics?.users.byRole?.RESPONDER ??
    summary?.users?.filter((u) => u.role === "RESPONDER").length ??
    0;
  const realtimeHealthy = Boolean(summary?.systemHealth?.realtime?.reachable);
  const metrics = overview?.analytics;
  const assignmentsAudit = overview?.audits?.assignments ?? [];
  const commanderPlans = overview?.audits?.commanderPlans ?? [];
  const persistedAnalyses = overview?.audits?.persistedAnalyses ?? [];
  const operationAudits = overview?.audits?.operationAudits ?? [];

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
            Manage RBAC users, govern forest divisions &amp; PostGIS geofences,
            monitor system-wide analytics, and audit assignments and AI plans.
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

      {/* Primary Governance Shortcuts */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              Personnel &amp; RBAC Permissions
            </span>
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="text-[22px] font-semibold text-foreground gs-tabular">
            {summary || overview ? `${activeUsers} / ${totalUsers} active` : "Loading..."}
          </p>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            Provision accounts, switch roles, and assign divisions ({responderCount}{" "}
            responder units provisioned).
          </p>
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover"
          >
            <span>Manage users &amp; permissions</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </SurfaceCard>

        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              Forest Divisions &amp; Areas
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
              Realtime server: {realtimeHealthy ? "Connected" : "Standby"}
            </span>
            <Link
              href="/admin/areas"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover"
            >
              <span>Manage divisions &amp; geofences</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </SurfaceCard>

        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-text-secondary">
              Alerts &amp; Operational Policies
            </span>
            <Settings className="h-4 w-4 text-text-secondary" aria-hidden="true" />
          </div>
          <p className="text-[22px] font-semibold text-foreground">
            {summary?.systemHealth?.geminiConfigured
              ? "All Engines Ready"
              : "DB + Realtime Ready"}
          </p>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            Configure operational thresholds, broadcast community alerts, and
            inspect subsystem diagnostics.
          </p>
          <Link
            href="/admin/settings"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:text-primary-hover"
          >
            <span>Configure alerts &amp; settings</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </SurfaceCard>
      </div>

      {/* System-Wide Analytics Strip */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              System-Wide Operational Analytics
            </h2>
          </div>
          <span className="text-[12px] text-text-muted">
            Live PostgreSQL + AI Runtime telemetry
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">Sightings Reported</p>
            <p className="mt-1 text-[20px] font-semibold text-foreground gs-tabular">
              {metrics ? metrics.reports.total : "—"}
            </p>
            <p className="text-[11px] text-text-secondary">
              {metrics ? `${metrics.reports.pendingVerification} awaiting verification` : "Loading..."}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">Incidents Tracked</p>
            <p className="mt-1 text-[20px] font-semibold text-foreground gs-tabular">
              {metrics ? metrics.incidents.total : "—"}
            </p>
            <p className="text-[11px] text-text-secondary">
              {metrics
                ? `${metrics.incidents.active} active (${metrics.incidents.critical} critical) · ${metrics.incidents.resolved} resolved`
                : "Loading..."}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">Patrol Assignments</p>
            <p className="mt-1 text-[20px] font-semibold text-foreground gs-tabular">
              {metrics ? metrics.assignments.total : "—"}
            </p>
            <p className="text-[11px] text-text-secondary">
              {metrics
                ? `${metrics.assignments.active} active · ${metrics.assignments.completed} done · ${metrics.assignments.rejected} rejected`
                : "Loading..."}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">AI Audits &amp; Alerts</p>
            <p className="mt-1 text-[20px] font-semibold text-foreground gs-tabular">
              {metrics ? metrics.ai.totalAnalyses : "—"}
            </p>
            <p className="text-[11px] text-text-secondary">
              {metrics
                ? `${metrics.alerts.deliveries} alert deliveries (${metrics.alerts.confirmations} confirmed)`
                : "Loading..."}
            </p>
          </div>
        </div>
      </SurfaceCard>

      {/* Assignments & AI Recommendations Audit Log */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Governance Audit Trail
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter audit records..."
              className="gs-surface-recessed h-8 rounded-lg px-2.5 text-[12px] text-foreground"
            />
            <div className="gs-surface-recessed inline-flex rounded-xl p-1">
              <button
                type="button"
                onClick={() => setAuditTab("assignments")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-[12px] font-medium transition-colors ${
                  auditTab === "assignments"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                Assignments ({assignmentsAudit.length})
              </button>
              <button
                type="button"
                onClick={() => setAuditTab("ai")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-[12px] font-medium transition-colors ${
                  auditTab === "ai"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
                AI Audits (
                {commanderPlans.length + persistedAnalyses.length + operationAudits.length})
              </button>
              <button
                type="button"
                onClick={() => setAuditTab("governance")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-[12px] font-medium transition-colors ${
                  auditTab === "governance"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-text-secondary hover:text-foreground"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Governance ({overview?.audits?.governanceAudits?.length ?? 0})
              </button>
            </div>
          </div>
        </div>

        {auditTab === "governance" ? (
          <div className="space-y-2 text-[12px]">
            {(overview?.audits?.governanceAudits ?? [])
              .filter(
                (g) =>
                  !auditSearch.trim() ||
                  `${g.category} ${g.action} ${g.actorName ?? ""} ${g.targetId ?? ""}`
                    .toLowerCase()
                    .includes(auditSearch.trim().toLowerCase()),
              )
              .map((g) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-secondary/40 px-3 py-2"
                >
                  <div>
                    <span className="font-semibold text-foreground">{g.action}</span>
                    <span className="ml-2 text-[11px] text-text-secondary">
                      {g.category} · by {g.actorName ?? "Admin"}
                      {g.targetId ? ` · Target ${g.targetId.slice(0, 12)}` : ""}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-text-muted">
                    {new Date(g.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            {(overview?.audits?.governanceAudits?.length ?? 0) === 0 && (
              <p className="text-[13px] text-text-secondary">
                No RBAC, operational area, settings, or verification governance events logged yet.
              </p>
            )}
          </div>
        ) : auditTab === "assignments" ? (
          assignmentsAudit.length === 0 ? (
            <p className="text-[13px] text-text-secondary">
              No patrol assignments logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-border text-text-secondary">
                    <th className="py-2 pr-3 font-medium">Incident</th>
                    <th className="py-2 pr-3 font-medium">Responder Unit</th>
                    <th className="py-2 pr-3 font-medium">Authorized By</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Dispatched</th>
                  </tr>
                </thead>
                <tbody>
                  {assignmentsAudit.map((row) => (
                    <tr key={row.id} className="border-b border-border/60">
                      <td className="py-2 pr-3 font-medium text-foreground">
                        {row.incident.title}
                        <span className="block text-[11px] font-normal text-text-muted">
                          {row.incident.village ?? "Odisha Sector"} · Risk {row.incident.riskLevel}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-text-secondary">
                        {row.responder.user.name}
                        <span className="block text-[11px] text-text-muted">
                          {row.responder.division ?? "Odisha Forest Division"}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-text-secondary">
                        {row.assignedBy.name} ({row.assignedBy.role})
                      </td>
                      <td className="py-2 pr-3">
                        <StatusBadge
                          tone={
                            row.status === "COMPLETED"
                              ? "success"
                              : row.status === "REJECTED" || row.status === "CANCELLED"
                                ? "critical"
                                : row.status === "PENDING"
                                  ? "warning"
                                  : "info"
                          }
                        >
                          {row.status}
                        </StatusBadge>
                      </td>
                      <td className="py-2 pr-3 text-text-muted gs-tabular">
                        {new Date(row.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="space-y-2.5 text-[12px]">
            {commanderPlans.map((plan) => (
              <div
                key={plan.planId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-secondary/40 px-3 py-2.5"
              >
                <div>
                  <span className="font-semibold text-foreground">
                    Commander Plan {plan.planId} · Incident {plan.incidentId}
                  </span>
                  <p className="text-[11px] text-text-secondary">
                    {plan.situationSummary}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone="info">{plan.modelName}</StatusBadge>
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
              </div>
            ))}

            {persistedAnalyses.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-secondary/30 px-3 py-2"
              >
                <div>
                  <span className="font-medium text-foreground">
                    AIAnalysis ({item.modelName ?? "gemini"}) · Report {item.reportId.slice(0, 8)}
                  </span>
                  <p className="text-[11px] text-text-secondary">
                    {item.summary ?? "Structured sighting analysis"} · Human verification{" "}
                    {item.requiresHumanVerification ? "required" : "completed"}
                  </p>
                </div>
                <StatusBadge
                  tone={
                    item.status === "COMPLETED"
                      ? "success"
                      : item.status === "FAILED"
                        ? "critical"
                        : "warning"
                  }
                >
                  {item.status}
                </StatusBadge>
              </div>
            ))}

            {operationAudits.map((entry) => (
              <div
                key={entry.auditId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2"
              >
                <div>
                  <span className="font-medium text-foreground">{entry.operation}</span>
                  <span className="ml-2 text-text-secondary">
                    {entry.model} · {entry.processingTime}ms
                  </span>
                </div>
                <StatusBadge tone={entry.success ? "success" : "warning"}>
                  {entry.status}
                </StatusBadge>
              </div>
            ))}

            {commanderPlans.length === 0 &&
            persistedAnalyses.length === 0 &&
            operationAudits.length === 0 ? (
              <p className="text-[13px] text-text-secondary">
                No AI recommendation or analysis records logged yet.
              </p>
            ) : null}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
