"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Globe,
  Info,
  KeyRound,
  LogOut,
  MapPin,
  Radio,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  User,
} from "lucide-react";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { SUPPORTED_LOCALES, type SupportedLocale } from "@/config/locales";
import { getDashboardPathForRole, getRoleDefinition } from "@/config/roles";
import { useAuth } from "@/hooks/use-auth";
import { useCitizen } from "@/hooks/use-citizen";
import { useLocale } from "@/hooks/use-locale";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import { useRealtime } from "@/providers/realtime-provider";

interface LiveResponderDetails {
  id: string;
  designation?: string | null;
  division?: string | null;
  status?: string;
  currentLatitude?: number | null;
  currentLongitude?: number | null;
  lastLocationAt?: string | null;
}

export function SharedProfileView() {
  const router = useRouter();
  const { session, logout } = useAuth();
  const { reports, alerts } = useCitizen();
  const {
    locale,
    setLocale,
    preferences,
    updatePreferences,
    resetPreferences,
  } = useLocale();
  const realtime = useRealtime();

  const [responderDetails, setResponderDetails] =
    useState<LiveResponderDetails | null>(null);
  const [responderNote, setResponderNote] = useState<string | null>(null);

  const user = session?.user ?? null;

  useEffect(() => {
    if (!user || user.role !== "RESPONDER" || session?.isDemo) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    fetch(API_ENDPOINTS.responders.me, {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          responder?: LiveResponderDetails;
          message?: string;
        } | null;
        if (!active) return;
        if (!res.ok || !json?.success || !json.responder) {
          setResponderNote(
            json?.message ??
              `Live responder profile unavailable (HTTP ${res.status}).`,
          );
          return;
        }
        setResponderDetails(json.responder);
        setResponderNote(null);
      })
      .catch((err: unknown) => {
        if (!active || (err instanceof Error && err.name === "AbortError")) {
          return;
        }
        setResponderNote("Unable to load live responder profile endpoint.");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [user, session?.isDemo]);

  if (!user || !session) {
    return null;
  }

  const roleDef = getRoleDefinition(user.role);
  const workspaceHref = getDashboardPathForRole(user.role);

  const citizenPendingCount = reports.filter(
    (r) => r.verificationStatus === "PENDING_VERIFICATION",
  ).length;
  const citizenVerifiedCount = reports.filter(
    (r) => r.verificationStatus === "VERIFIED",
  ).length;
  const activeAlertsCount = alerts.filter((a) => a.isActive).length;

  const handleSignOut = async () => {
    await logout();
    router.push("/login");
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-primary">
            {roleDef.workspaceLabel} · Account &amp; Preferences
          </p>
          <h1 className="mt-1 text-[26px] sm:text-[28px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            User Profile
          </h1>
          <p className="mt-1 text-[13px] text-text-secondary max-w-2xl">
            Authenticated account summary, role-specific assignment details,
            device-local preferences, and session controls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {session.isDemo && (
            <SampleDataNotice label="Demo Mode · Fictional preview profile" />
          )}
          <Link
            href={workspaceHref}
            className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Return to workspace
          </Link>
        </div>
      </header>

      {/* Primary Profile Overview Card */}
      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border-subtle pb-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary-soft border border-[#CADCCA] text-[15px] font-semibold text-primary">
              {user.initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[17px] font-semibold text-foreground truncate">
                  {user.fullName}
                </h2>
                <StatusBadge tone="success">{roleDef.label}</StatusBadge>
                <StatusBadge tone={session.isDemo ? "warning" : "info"} showDot>
                  {session.isDemo ? "Demo Session" : "Active Account"}
                </StatusBadge>
              </div>
              <p className="mt-0.5 text-[13px] text-text-secondary truncate">
                {user.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="gs-btn-secondary inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-medium text-danger hover:bg-[#F9EAEA] shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {session.isDemo ? "Sign out (Demo)" : "Sign out"}
          </button>
        </div>

        {/* Account Fields Supported by Current Auth Contract */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">Full name</p>
            <p className="mt-0.5 text-[13px] font-medium text-foreground">
              {user.fullName}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">Email address</p>
            <p className="mt-0.5 text-[13px] font-medium text-foreground truncate">
              {user.email}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">
              Assigned area / division
            </p>
            <p className="mt-0.5 text-[13px] font-medium text-foreground">
              {user.areaLabel ??
                responderDetails?.division ??
                "Not specified in session"}
            </p>
          </div>
          <div className="gs-surface-soft rounded-xl px-3.5 py-2.5">
            <p className="text-[11px] text-text-muted">
              Phone &amp; created timestamp
            </p>
            <p className="mt-0.5 text-[12px] text-text-secondary">
              Not exposed by current <code className="font-mono">/auth/me</code>{" "}
              response
            </p>
          </div>
        </div>
      </SurfaceCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Role-Specific Context */}
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              {roleDef.label} Role Scope
            </h2>
          </div>
          <p className="text-[13px] text-text-secondary leading-relaxed">
            {roleDef.description}
          </p>

          {user.role === "CITIZEN" && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">Locality</p>
                  <p className="mt-0.5 text-[12px] font-medium text-foreground truncate">
                    {user.areaLabel ?? "Unlisted"}
                  </p>
                </div>
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">Reports</p>
                  <p className="mt-0.5 text-[14px] font-semibold text-foreground gs-tabular">
                    {reports.length}
                  </p>
                </div>
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">Verified</p>
                  <p className="mt-0.5 text-[14px] font-semibold text-foreground gs-tabular">
                    {citizenVerifiedCount}
                  </p>
                </div>
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">Active alerts</p>
                  <p className="mt-0.5 text-[14px] font-semibold text-foreground gs-tabular">
                    {activeAlertsCount}
                    <span className="ml-1 text-[10px] font-normal text-text-muted">
                      ({citizenPendingCount} pending)
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/citizen/my-reports"
                  className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
                >
                  Open My Reports
                </Link>
                <Link
                  href="/citizen/alerts"
                  className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
                >
                  Safety Alerts
                </Link>
              </div>
            </div>
          )}

          {user.role === "OFFICER" && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">
                    Assigned division
                  </p>
                  <p className="mt-0.5 text-[13px] font-medium text-foreground">
                    {user.areaLabel ?? realtime.divisionId}
                  </p>
                </div>
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">
                    Telemetry stream posture
                  </p>
                  <p className="mt-0.5 text-[13px] font-medium text-foreground">
                    {session.isDemo
                      ? "Demo preview (live socket off)"
                      : `Socket.IO: ${realtime.socketState}`}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/officer/incidents"
                  className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
                >
                  Incident Queue
                </Link>
                <Link
                  href="/officer/map"
                  className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
                >
                  Live Operations Map
                </Link>
              </div>
            </div>
          )}

          {user.role === "RESPONDER" && (
            <div className="space-y-3 pt-1">
              {responderNote && (
                <p className="text-[12px] text-warning">{responderNote}</p>
              )}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">
                    Unit / designation
                  </p>
                  <p className="mt-0.5 text-[13px] font-medium text-foreground">
                    {responderDetails?.designation ??
                      user.areaLabel ??
                      "Field Unit"}
                  </p>
                </div>
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">Division</p>
                  <p className="mt-0.5 text-[13px] font-medium text-foreground">
                    {responderDetails?.division ?? "Assigned Sector"}
                  </p>
                </div>
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">
                    Availability status
                  </p>
                  <p className="mt-0.5 text-[13px] font-medium text-foreground">
                    {responderDetails?.status ??
                      (session.isDemo ? "Demo standby" : "Check Field Console")}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/responder/dashboard"
                  className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
                >
                  <Radio className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Field Workspace
                </Link>
                <Link
                  href="/responder/assignments"
                  className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
                >
                  Current Assignment
                </Link>
              </div>
            </div>
          )}

          {user.role === "ADMIN" && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">
                    Authorised scope
                  </p>
                  <p className="mt-0.5 text-[13px] font-medium text-foreground">
                    {user.areaLabel ?? "Platform Administration"}
                  </p>
                </div>
                <div className="gs-surface-soft rounded-xl px-3 py-2">
                  <p className="text-[11px] text-text-muted">
                    Governance permissions
                  </p>
                  <p className="mt-0.5 text-[13px] font-medium text-foreground">
                    User directory, area oversight, system health
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/admin/users"
                  className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
                >
                  User Management
                </Link>
                <Link
                  href="/admin/areas"
                  className="gs-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12px] font-medium"
                >
                  <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Operational Areas
                </Link>
              </div>
            </div>
          )}
        </SurfaceCard>

        {/* Device-Local Account & Accessibility Preferences */}
        <SurfaceCard elevation="raised" padding="md" className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <SlidersHorizontal
                  className="h-4 w-4 text-primary"
                  aria-hidden="true"
                />
                <h2 className="text-[15px] font-semibold text-foreground">
                  Device-Local Preferences
                </h2>
              </div>
              <p className="mt-1 text-[12px] text-text-secondary">
                Saved only in this browser (no credentials or personal profile
                fields are stored locally).
              </p>
            </div>
            <button
              type="button"
              onClick={resetPreferences}
              className="gs-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium shrink-0"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          </div>

          {/* Language Selector */}
          <div className="gs-surface-soft rounded-xl p-3 space-y-2">
            <label
              htmlFor="profile-language-select"
              className="flex items-center gap-1.5 text-[13px] font-medium text-foreground"
            >
              <Globe className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Interface language
            </label>
            <select
              id="profile-language-select"
              value={locale}
              onChange={(e) => setLocale(e.target.value as SupportedLocale)}
              className="gs-surface-recessed h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
            >
              {SUPPORTED_LOCALES.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.nativeLabel} — {opt.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-text-muted">
              Applies immediately across Citizen Portal views and persists on this
              device. Officer &amp; Admin telemetry remain in English.
            </p>
          </div>

          {/* Accessibility Toggles */}
          <div className="space-y-2.5">
            <label className="gs-surface-soft flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 cursor-pointer">
              <div>
                <p className="text-[13px] font-medium text-foreground">
                  Reduced interface motion
                </p>
                <p className="text-[11px] text-text-secondary">
                  Disables UI transitions and map zoom animations cleanly.
                </p>
              </div>
              <input
                type="checkbox"
                checked={preferences.reducedMotion}
                onChange={(e) =>
                  updatePreferences({ reducedMotion: e.target.checked })
                }
                className="h-4 w-4 accent-primary rounded cursor-pointer shrink-0"
              />
            </label>

            <label className="gs-surface-soft flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 cursor-pointer">
              <div>
                <p className="text-[13px] font-medium text-foreground">
                  Enhanced keyboard focus rings
                </p>
                <p className="text-[11px] text-text-secondary">
                  Increases focus outline visibility for keyboard navigation.
                </p>
              </div>
              <input
                type="checkbox"
                checked={preferences.strongFocusRing}
                onChange={(e) =>
                  updatePreferences({ strongFocusRing: e.target.checked })
                }
                className="h-4 w-4 accent-primary rounded cursor-pointer shrink-0"
              />
            </label>
          </div>
        </SurfaceCard>
      </div>

      {/* Honest Read-Only Editing & Security Status */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SurfaceCard elevation="soft" padding="md" className="space-y-2">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-foreground">
              Profile Editing Status (Read-Only)
            </h2>
          </div>
          <p className="text-[12px] text-text-secondary leading-relaxed">
            Account details above reflect the current read-only{" "}
            <code className="font-mono text-foreground">/api/v1/auth/me</code>{" "}
            session payload. Updating display name, phone number, or assigned
            locality requires a backend{" "}
            <code className="font-mono text-foreground">PATCH</code> profile
            endpoint and is intentionally kept read-only until connected.
          </p>
          <p className="text-[11px] text-text-muted">
            Role and division permissions are managed solely by authorized
            administrators.
          </p>
        </SurfaceCard>

        <SurfaceCard elevation="soft" padding="md" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-foreground">
                Account Security &amp; Session
              </h2>
            </div>
            <StatusBadge tone={session.isDemo ? "warning" : "success"}>
              {session.isDemo ? "Demo Auth" : "HTTP-Only JWT Cookie"}
            </StatusBadge>
          </div>
          <ul className="space-y-1 text-[12px] text-text-secondary">
            <li className="flex items-center gap-1.5">
              <CheckCircle2
                className="h-3.5 w-3.5 text-success shrink-0"
                aria-hidden="true"
              />
              <span>
                {session.expiresAt
                  ? `Session expires ${new Date(session.expiresAt).toLocaleString()}`
                  : "Session verified for active browser session"}
              </span>
            </li>
            <li className="flex items-center gap-1.5">
              <ShieldCheck
                className="h-3.5 w-3.5 text-text-muted shrink-0"
                aria-hidden="true"
              />
              <span>
                Self-service password updates and multi-device session
                revocation require backend security endpoints not yet exposed.
              </span>
            </li>
          </ul>
        </SurfaceCard>
      </div>
    </div>
  );
}
