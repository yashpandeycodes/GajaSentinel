"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BatteryCharging,
  Camera,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  History,
  LocateFixed,
  Navigation,
  Radio,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";
import { OdishaLeafletMap } from "@/components/map/odisha-leaflet-map";
import { ActionConfirmationDialog } from "@/components/officer/action-confirmation-dialog";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type {
  SnapshotCluster,
  SnapshotGeofence,
  SnapshotVillage,
} from "@/lib/geo/live-map-utils";
import { useRealtime } from "@/providers/realtime-provider";

interface ReverseLocationInfo {
  villageName: string;
  districtName: string;
  divisionName: string;
  stateName: string;
  source: string;
  recordedAtIso: string;
}

type ResponderProfileDto = {
  id: string;
  userId: string;
  designation?: string | null;
  division?: string | null;
  status: string;
  currentLatitude?: number | null;
  currentLongitude?: number | null;
  lastLocationAt?: string | null;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
};

type AssignmentDto = {
  id: string;
  incidentId: string;
  responderId: string;
  status: string;
  instructions?: string | null;
  createdAt: string;
  updatedAt: string;
  acceptedAt?: string | null;
  arrivedAt?: string | null;
  completedAt?: string | null;
  incident?: {
    id: string;
    title: string;
    description: string;
    village?: string | null;
    district?: string | null;
    latitude: number;
    longitude: number;
    riskLevel: string;
    status: string;
  };
  assignedBy?: {
    id: string;
    name: string;
    role: string;
  };
};

interface ResponderWorkspaceProps {
  section?: "overview" | "assignments" | "history";
}

const ACTIVE_ASSIGNMENT_STATES = new Set([
  "PENDING",
  "ACCEPTED",
  "EN_ROUTE",
  "ON_SITE",
]);

function mapBackendStatusToSocket(
  status: string,
): "available" | "dispatched" | "on_scene" | "unavailable" | "offline" {
  switch (status) {
    case "AVAILABLE":
      return "available";
    case "ASSIGNED":
    case "EN_ROUTE":
      return "dispatched";
    case "ON_SITE":
      return "on_scene";
    case "OFF_DUTY":
      return "offline";
    default:
      return "unavailable";
  }
}

export function ResponderWorkspace({
  section = "overview",
}: ResponderWorkspaceProps) {
  const { session } = useAuth();
  const realtime = useRealtime();
  const isDemo = Boolean(session?.isDemo);

  const [profile, setProfile] = useState<ResponderProfileDto | null>(null);
  const [assignments, setAssignments] = useState<AssignmentDto[]>([]);
  const [assignmentsError, setAssignmentsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isDemo);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "warning" | "critical";
    message: string;
  } | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [pendingRejectAssignment, setPendingRejectAssignment] =
    useState<AssignmentDto | null>(null);

  const effectiveLoading = isDemo ? false : loading;
  const effectiveAssignmentsError = isDemo ? null : assignmentsError;

  // Consent-gated GPS tracking state
  const [trackingConsent, setTrackingConsent] = useState(false);
  const [watchEnabled, setWatchEnabled] = useState(false);
  const [manualLat, setManualLat] = useState("20.9517");
  const [manualLng, setManualLng] = useState("85.0985");
  const [manualAccuracy, setManualAccuracy] = useState("18");
  const [lastGpsAck, setLastGpsAck] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [geoGeofences, setGeoGeofences] = useState<SnapshotGeofence[]>([]);
  const [geoVillages, setGeoVillages] = useState<SnapshotVillage[]>([]);
  const [geoClusters, setGeoClusters] = useState<SnapshotCluster[]>([]);
  const [reverseGeo, setReverseGeo] = useState<ReverseLocationInfo | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        addEventListener: (ev: string, fn: () => void) => void;
        removeEventListener: (ev: string, fn: () => void) => void;
      }>;
    };
    let cleanupBattery: (() => void) | undefined;
    nav.getBattery?.().then((batt) => {
      const update = () => setBatteryPct(Math.round(batt.level * 100));
      update();
      batt.addEventListener("levelchange", update);
      cleanupBattery = () => batt.removeEventListener("levelchange", update);
    }).catch(() => {});

    const timer = window.setInterval(() => setNowTickMs(Date.now()), 15_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(timer);
      cleanupBattery?.();
    };
  }, []);

  // Route obstruction form state
  const [obstructionDesc, setObstructionDesc] = useState("");
  const [obstructionSeverity, setObstructionSeverity] = useState<
    "low" | "moderate" | "high" | "blocking"
  >("blocking");
  const [obstructionStatus, setObstructionStatus] = useState<string | null>(
    null,
  );

  // Field observation upload state
  const [obsAssignmentId, setObsAssignmentId] = useState("");
  const [obsNote, setObsNote] = useState("");
  const [obsCount, setObsCount] = useState("");
  const [obsTag, setObsTag] = useState("HERD_CONFIRMED");
  const [obsPhoto, setObsPhoto] = useState<File | null>(null);
  const [obsStatus, setObsStatus] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastWatchSentRef = useRef<number>(0);

  const fetchResponderSnapshot = useCallback(async () => {
    if (!session || session.user.role !== "RESPONDER" || session.isDemo) {
      return {
        profile: null as ResponderProfileDto | null,
        assignments: [] as AssignmentDto[],
        geofences: [] as SnapshotGeofence[],
        villages: [] as SnapshotVillage[],
        clusters: [] as SnapshotCluster[],
        assignmentsError: null as string | null,
        feedback: null as {
          tone: "success" | "warning" | "critical";
          message: string;
        } | null,
      };
    }

    try {
      const [meRes, assignRes, geoRes] = await Promise.all([
        fetch(API_ENDPOINTS.responders.me, {
          credentials: "include",
          cache: "no-store",
        }),
        fetch(`${API_ENDPOINTS.assignments.list}?limit=50`, {
          credentials: "include",
          cache: "no-store",
        }),
        fetch(API_ENDPOINTS.geo.snapshot, {
          credentials: "include",
          cache: "no-store",
        }).catch(() => null),
      ]);

      const meData = (await meRes.json().catch(() => null)) as {
        success?: boolean;
        responder?: ResponderProfileDto;
        message?: string;
      } | null;
      const assignData = (await assignRes.json().catch(() => null)) as {
        success?: boolean;
        assignments?: AssignmentDto[];
      } | null;
      const geoData = geoRes
        ? ((await geoRes.json().catch(() => null)) as {
            success?: boolean;
            geofences?: SnapshotGeofence[];
            villages?: SnapshotVillage[];
            clusters?: SnapshotCluster[];
          } | null)
        : null;

      return {
        profile: meRes.ok && meData?.responder ? meData.responder : null,
        assignments:
          assignRes.ok && Array.isArray(assignData?.assignments)
            ? assignData.assignments
            : [],
        geofences: geoData?.geofences ?? [],
        villages: geoData?.villages ?? [],
        clusters: geoData?.clusters ?? [],
        assignmentsError: assignRes.ok
          ? null
          : `Unable to load assignments (HTTP ${assignRes.status}).`,
        feedback:
          !meRes.ok && meData?.message
            ? { tone: "warning" as const, message: meData.message }
            : null,
      };
    } catch {
      return {
        profile: null as ResponderProfileDto | null,
        assignments: [] as AssignmentDto[],
        geofences: [] as SnapshotGeofence[],
        villages: [] as SnapshotVillage[],
        clusters: [] as SnapshotCluster[],
        assignmentsError: "Network error while loading assignments.",
        feedback: {
          tone: "critical" as const,
          message: "Failed to load responder workspace from backend.",
        },
      };
    }
  }, [session]);

  const identifyResponderSector = useCallback(
    async (latitude: number, longitude: number) => {
      if (isDemo) return;
      try {
        const res = await fetch(API_ENDPOINTS.geo.reverse, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ latitude, longitude }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          success?: boolean;
          villageName?: string;
          districtName?: string;
          divisionName?: string;
          stateName?: string;
          source?: string;
          recordedAtIso?: string;
        };
        if (json.success && json.divisionName) {
          setReverseGeo({
            villageName: json.villageName ?? "Field Sector",
            districtName: json.districtName ?? "Odisha",
            divisionName: json.divisionName,
            stateName: json.stateName ?? "Odisha",
            source: json.source ?? "Spatial Lookup",
            recordedAtIso: json.recordedAtIso ?? new Date().toISOString(),
          });
        }
      } catch {
        // Non-blocking reverse geocoding enrichment
      }
    },
    [isDemo],
  );

  const loadResponderData = useCallback(async () => {
    if (isDemo) return;
    setLoading(true);
    try {
      const snapshot = await fetchResponderSnapshot();
      if (snapshot.profile) {
        setProfile(snapshot.profile);
        if (
          typeof snapshot.profile.currentLatitude === "number" &&
          typeof snapshot.profile.currentLongitude === "number"
        ) {
          void identifyResponderSector(
            snapshot.profile.currentLatitude,
            snapshot.profile.currentLongitude,
          );
        }
      }
      setGeoGeofences(snapshot.geofences);
      setGeoVillages(snapshot.villages);
      setGeoClusters(snapshot.clusters);
      setAssignments(snapshot.assignments);
      setAssignmentsError(snapshot.assignmentsError);
      if (snapshot.feedback) setFeedback(snapshot.feedback);
    } finally {
      setLoading(false);
    }
  }, [fetchResponderSnapshot, identifyResponderSector, isDemo]);

  useEffect(() => {
    if (isDemo) return;
    let active = true;
    void fetchResponderSnapshot().then((snapshot) => {
      if (!active) return;
      if (snapshot.profile) {
        setProfile(snapshot.profile);
        if (
          typeof snapshot.profile.currentLatitude === "number" &&
          typeof snapshot.profile.currentLongitude === "number"
        ) {
          void identifyResponderSector(
            snapshot.profile.currentLatitude,
            snapshot.profile.currentLongitude,
          );
        }
      }
      setGeoGeofences(snapshot.geofences);
      setGeoVillages(snapshot.villages);
      setGeoClusters(snapshot.clusters);
      setAssignments(snapshot.assignments);
      setAssignmentsError(snapshot.assignmentsError);
      if (snapshot.feedback) setFeedback(snapshot.feedback);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchResponderSnapshot, identifyResponderSector, isDemo, realtime.lastAssignmentSignalAt]);

  const activeAssignments = useMemo(
    () => assignments.filter((a) => ACTIVE_ASSIGNMENT_STATES.has(a.status)),
    [assignments],
  );
  const pastAssignments = useMemo(
    () => assignments.filter((a) => !ACTIVE_ASSIGNMENT_STATES.has(a.status)),
    [assignments],
  );
  const primaryAssignment = activeAssignments[0] ?? null;

  const handleShiftStatusChange = async (
    nextStatus: "AVAILABLE" | "UNAVAILABLE" | "OFF_DUTY",
  ) => {
    if (isDemo) {
      setFeedback({
        tone: "warning",
        message:
          "Demo Mode active: shift availability updates require a signed-in Responder account.",
      });
      return;
    }

    setBusyActionId(`shift:${nextStatus}`);
    setFeedback(null);
    try {
      const res = await fetch(API_ENDPOINTS.responders.meStatus, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;

      if (!res.ok) {
        setFeedback({
          tone: "warning",
          message: data?.message ?? "Unable to update availability status.",
        });
        return;
      }

      if (realtime.socketState === "connected") {
        await realtime.emitResponderStatus({
          status: mapBackendStatusToSocket(nextStatus),
          activeDuty: nextStatus === "AVAILABLE",
          trackingConsent,
          reason: `Responder set status to ${nextStatus}`,
        });
      }

      setFeedback({
        tone: "success",
        message: `Availability updated to ${nextStatus}.`,
      });
      await loadResponderData();
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAssignmentAction = async (
    assignment: AssignmentDto,
    nextStatus: "ACCEPTED" | "REJECTED" | "EN_ROUTE" | "ON_SITE" | "COMPLETED",
    rejectReason?: string,
  ) => {
    if (isDemo) {
      setFeedback({
        tone: "warning",
        message:
          "Demo Mode active: assignment lifecycle updates require a signed-in Responder account.",
      });
      return;
    }

    setBusyActionId(`assign:${assignment.id}:${nextStatus}`);
    setFeedback(null);
    try {
      const res = await fetch(
        API_ENDPOINTS.assignments.status(assignment.id),
        {
          method: "PATCH",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            status: nextStatus,
            ...(nextStatus === "REJECTED" && rejectReason
              ? { rejectionReason: rejectReason }
              : {}),
          }),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;

      if (!res.ok) {
        setFeedback({
          tone: "warning",
          message: data?.message ?? "Assignment transition failed.",
        });
        return;
      }

      // Notify Member 3 Socket.IO workflows when lifecycle milestone crosses real-time triggers
      if (realtime.socketState === "connected") {
        if (nextStatus === "ACCEPTED") {
          await realtime.emitAssignmentLifecycle("assignment:accepted", {
            assignmentId: assignment.id,
            incidentId: assignment.incidentId,
          });
        } else if (nextStatus === "REJECTED") {
          await realtime.emitAssignmentLifecycle("assignment:rejected", {
            assignmentId: assignment.id,
            incidentId: assignment.incidentId,
            reason:
              rejectReason ||
              "Rejected by field responder from responder console",
          });
        } else if (nextStatus === "ON_SITE") {
          await realtime.emitAssignmentLifecycle("responder:arrived", {
            assignmentId: assignment.id,
            incidentId: assignment.incidentId,
          });
        }
      }

      if (nextStatus === "COMPLETED") {
        setWatchEnabled(false);
        setTrackingConsent(false);
        if (realtime.socketState === "connected" && profile) {
          await realtime.emitResponderStatus({
            status: "available",
            activeDuty: true,
            trackingConsent: false,
            reason: "Automatic GPS stop on assignment completion",
          });
        }
        setLastGpsAck("Assignment completed — live GPS stream automatically stopped.");
      }

      setFeedback({
        tone: "success",
        message: `Assignment marked ${nextStatus.replaceAll("_", " ")}.`,
      });
      await loadResponderData();
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConsentToggle = async (nextConsent: boolean) => {
    setTrackingConsent(nextConsent);
    if (!nextConsent) {
      setWatchEnabled(false);
    }
    if (realtime.socketState === "connected" && profile) {
      const ack = await realtime.emitResponderStatus({
        status: mapBackendStatusToSocket(profile.status),
        activeDuty: profile.status !== "OFF_DUTY",
        trackingConsent: nextConsent,
        reason: nextConsent
          ? "Responder granted live GPS consent"
          : "Responder paused GPS consent",
      });
      setLastGpsAck(
        ack.ok
          ? nextConsent
            ? "GPS tracking consent active on realtime server."
            : "GPS tracking paused."
          : `Status sync: ${ack.message ?? ack.errorCode}`,
      );
    }
  };

  const sendCoordinates = useCallback(
    async (latitude: number, longitude: number, accuracyMeters: number) => {
      if (!trackingConsent) {
        setLastGpsAck("Enable active-duty GPS tracking consent first.");
        return;
      }
      const trackingStatus =
        primaryAssignment?.status === "ON_SITE"
          ? "arriving"
          : "active";

      const ack = await realtime.emitLocationUpdate({
        latitude,
        longitude,
        accuracyMeters,
        assignmentId: primaryAssignment?.id,
        trackingStatus,
      });

      void identifyResponderSector(latitude, longitude);

      if (ack.ok) {
        setLastGpsAck(
          `Sent (${latitude.toFixed(5)}, ${longitude.toFixed(5)}) ±${Math.round(accuracyMeters)}m at ${new Date().toLocaleTimeString()}`,
        );
      } else {
        setLastGpsAck(
          `Rejected (${ack.errorCode ?? "ERR"}): ${ack.message ?? "Unknown error"}`,
        );
      }
    },
    [identifyResponderSector, primaryAssignment?.id, primaryAssignment?.status, realtime, trackingConsent],
  );

  // Optional browser geolocation stream when responder enables both consent & watch
  useEffect(() => {
    if (!watchEnabled || !trackingConsent) {
      if (watchIdRef.current !== null && typeof navigator !== "undefined") {
        navigator.geolocation?.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastWatchSentRef.current < 4500) return;
        lastWatchSentRef.current = now;
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Math.max(pos.coords.accuracy || 15, 1);
        setManualLat(lat.toFixed(5));
        setManualLng(lng.toFixed(5));
        setManualAccuracy(String(Math.round(acc)));
        void sendCoordinates(lat, lng, acc);
      },
      (err) => {
        setLastGpsAck(`Browser GPS error: ${err.message}. Use manual check-in.`);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );

    return () => {
      if (watchIdRef.current !== null && typeof navigator !== "undefined") {
        navigator.geolocation?.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [watchEnabled, trackingConsent, sendCoordinates]);

  const handleCaptureBrowserGpsOnce = () => {
    if (!trackingConsent) {
      setLastGpsAck("Enable active-duty GPS tracking consent first.");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLastGpsAck("Browser geolocation unsupported; enter manual sector coordinates.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Math.max(pos.coords.accuracy || 15, 1);
        setManualLat(lat.toFixed(5));
        setManualLng(lng.toFixed(5));
        setManualAccuracy(String(Math.round(acc)));
        void sendCoordinates(lat, lng, acc);
      },
      (err) => {
        setLastGpsAck(
          `GPS permission/capture failed (${err.message}). Use manual check-in.`,
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleManualPing = async () => {
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    const acc = Number(manualAccuracy);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(acc)) {
      setLastGpsAck("Enter valid finite numbers for latitude, longitude, and accuracy.");
      return;
    }
    await sendCoordinates(lat, lng, acc);
  };

  const handleReportObstruction = async () => {
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    if (obstructionDesc.trim().length < 5) {
      setObstructionStatus("Please describe the road obstruction (at least 5 characters).");
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setObstructionStatus("Valid coordinates are required to report obstruction.");
      return;
    }

    setBusyActionId("obstruction");
    try {
      const ack = await realtime.emitRouteObstruction({
        incidentId: primaryAssignment?.incidentId,
        assignmentId: primaryAssignment?.id,
        latitude: lat,
        longitude: lng,
        severity: obstructionSeverity,
        description: obstructionDesc.trim(),
      });
      if (ack.ok) {
        setObstructionStatus(
          "Road obstruction reported. Command reassessment triggered for officers.",
        );
        setObstructionDesc("");
      } else {
        setObstructionStatus(
          `Failed (${ack.errorCode ?? "ERR"}): ${ack.message ?? "Unable to emit obstruction."}`,
        );
      }
    } finally {
      setBusyActionId(null);
    }
  };

  const liveSelfLocation = profile
    ? realtime.responderLocations[profile.id]
    : undefined;

  const headingTitle =
    section === "assignments"
      ? "Active Assignments"
      : section === "history"
        ? "Dispatch History"
        : "Responder Field Operations";

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Field Operations · {profile?.division ?? "Odisha Forest Division"}
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            {headingTitle}
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            {profile
              ? `${profile.user?.name ?? session?.user.fullName} · ${profile.designation ?? "Rapid Response Unit"} — Set duty status, share live GPS when active, and update dispatch milestones.`
              : "Set duty availability, enable live GPS sharing, and accept or update active dispatches."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDemo && (
            <SampleDataNotice label="Demo Mode · Sample responder preview" />
          )}
          <StatusBadge
            tone={isOnline ? "success" : "critical"}
          >
            {isOnline ? (
              <span className="inline-flex items-center gap-1">
                <Wifi className="h-3 w-3" /> Online
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <WifiOff className="h-3 w-3" /> Offline
              </span>
            )}
          </StatusBadge>
          {batteryPct !== null && (
            <StatusBadge tone={batteryPct <= 20 ? "warning" : "neutral"}>
              <span className="inline-flex items-center gap-1">
                <BatteryCharging className="h-3 w-3" /> {batteryPct}%
              </span>
            </StatusBadge>
          )}
          <StatusBadge
            tone={
              realtime.socketState === "connected"
                ? "success"
                : realtime.socketState === "degraded"
                  ? "warning"
                  : "neutral"
            }
            showDot
          >
            {realtime.socketState === "connected"
              ? "Live Sync Active"
              : `Status: ${realtime.socketState}`}
          </StatusBadge>
          {profile ? (
            <StatusBadge
              tone={
                profile.status === "AVAILABLE"
                  ? "success"
                  : profile.status === "OFF_DUTY"
                    ? "neutral"
                    : "info"
              }
            >
              Unit: {profile.status}
            </StatusBadge>
          ) : null}
          {!isDemo && (
            <button
              type="button"
              onClick={() => void loadResponderData()}
              className="gs-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[13px] font-medium"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          )}
        </div>
      </header>

      {feedback ? (
        <SurfaceCard elevation="soft" padding="sm" className="border-border">
          <div className="flex items-center justify-between gap-3 text-[13px]">
            <span className="font-medium text-foreground">{feedback.message}</span>
            <StatusBadge tone={feedback.tone}>{feedback.tone}</StatusBadge>
          </div>
        </SurfaceCard>
      ) : null}

      {section !== "history" &&
      (activeAssignments.length > 0 ||
        geoGeofences.length > 0 ||
        geoVillages.length > 0 ||
        Boolean(
          liveSelfLocation ||
            (profile?.currentLatitude && profile?.currentLongitude),
        )) ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-foreground">
                Patrol Navigation Map, Alert Zones &amp; Route Hazards
              </h2>
              <p className="text-[12px] text-text-secondary">
                {activeAssignments.length} assigned target(s) · {geoGeofences.length} alert/buffer zone(s) · {geoVillages.length} village(s) · {realtime.routeObstructions.length} reported road obstruction(s)
              </p>
            </div>
            {reverseGeo && (
              <div className="rounded-lg border border-primary/25 bg-primary-soft/30 px-2.5 py-1 text-[11px] text-foreground">
                <span className="font-semibold text-primary">
                  {reverseGeo.villageName}
                </span>{" "}
                · {reverseGeo.districtName} · {reverseGeo.divisionName}
              </div>
            )}
          </div>
          <OdishaLeafletMap
            incidents={activeAssignments
              .filter((a) => a.incident)
              .map((a) => ({
                id: a.incident!.id,
                lat: a.incident!.latitude,
                lng: a.incident!.longitude,
                label: `${a.incident!.title} (${a.incident!.village ?? a.incident!.district ?? "Assigned Sector"})`,
                riskLevel:
                  a.incident!.riskLevel === "CRITICAL"
                    ? "CRITICAL"
                    : a.incident!.riskLevel === "HIGH"
                      ? "HIGH"
                      : a.incident!.riskLevel === "LOW"
                        ? "LOW"
                        : "MODERATE",
              }))}
            responders={
              liveSelfLocation || (profile?.currentLatitude && profile?.currentLongitude)
                ? [
                    {
                      id: profile?.id ?? "self",
                      lat: liveSelfLocation?.latitude ?? profile!.currentLatitude!,
                      lng: liveSelfLocation?.longitude ?? profile!.currentLongitude!,
                      label: profile?.user?.name ?? "Your Unit",
                      isLive: Boolean(liveSelfLocation),
                    },
                  ]
                : []
            }
            geofences={geoGeofences.map((gf) => ({
              id: gf.id,
              name: gf.name,
              lat: gf.center?.latitude,
              lng: gf.center?.longitude,
              radiusMeters: gf.radiusMeters,
              polygonRing: gf.polygonRing,
              zoneType: gf.zoneType,
              dynamicLevel: gf.dynamicZoneLevel,
            }))}
            villages={geoVillages.map((v) => ({
              id: v.id,
              name: v.name,
              center: v.center,
              population: v.population,
            }))}
            clusters={geoClusters.map((c) => ({
              id: c.id,
              centroid: c.centroid,
              radiusMeters: c.radiusMeters,
              incidentCount: c.incidentCount,
              verifiedCount: c.verifiedCount,
              status: c.status,
            }))}
            obstructions={realtime.routeObstructions.map((o) => ({
              id: o.eventId,
              description: o.description,
              severity: o.severity,
              lat: o.latitude,
              lng: o.longitude,
            }))}
            responderRoutes={
              (liveSelfLocation || (profile?.currentLatitude && profile?.currentLongitude))
                ? activeAssignments
                    .filter((a) => a.incident)
                    .map((a) => ({
                      id: `route-${a.id}`,
                      responderLabel: profile?.user?.name ?? "Your Unit",
                      incidentLabel: a.incident!.title,
                      coordinates: [
                        [
                          liveSelfLocation?.latitude ?? profile!.currentLatitude!,
                          liveSelfLocation?.longitude ?? profile!.currentLongitude!,
                        ],
                        [a.incident!.latitude, a.incident!.longitude],
                      ],
                    }))
                : []
            }
            showCorridors
            onMapClick={({ lat, lng }) => {
              setManualLat(lat.toFixed(5));
              setManualLng(lng.toFixed(5));
              void identifyResponderSector(lat, lng);
            }}
            heightClass="h-[280px]"
          />
          {realtime.geofenceTransitions.length > 0 && (
            <div className="space-y-1 text-[12px]">
              {realtime.geofenceTransitions.slice(0, 3).map((gt) => (
                <p key={gt.eventId} className="text-primary flex items-center gap-1.5">
                  <LocateFixed className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Geofence {gt.transition}: <strong>{gt.zoneName}</strong> ({gt.zoneType ?? "zone"}) — advisory patrol awareness
                  </span>
                </p>
              ))}
            </div>
          )}
          {realtime.routeObstructions.length > 0 && (
            <div className="space-y-1 text-[12px]">
              {realtime.routeObstructions.slice(0, 3).map((obs) => (
                <p key={obs.eventId} className="text-warning flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    [{obs.severity.toUpperCase()}] {obs.description}
                  </span>
                </p>
              ))}
            </div>
          )}
        </SurfaceCard>
      ) : null}

      {section === "overview" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <SurfaceCard elevation="raised" padding="md" className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-foreground">
                Duty Availability
              </span>
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
            <p className="text-[12px] text-text-secondary">
              Toggle patrol shift availability. Locked automatically while an
              assignment is active.
            </p>
            <div className="flex flex-wrap gap-2">
              {(["AVAILABLE", "UNAVAILABLE", "OFF_DUTY"] as const).map(
                (st) => {
                  const isCurrent = profile?.status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={busyActionId !== null || isCurrent}
                      onClick={() => void handleShiftStatusChange(st)}
                      className={`min-h-9 rounded-xl border px-3 text-[12px] font-medium transition ${
                        isCurrent
                          ? "border-primary bg-primary text-white"
                          : "border-border bg-surface text-foreground hover:bg-surface-secondary disabled:opacity-60"
                      }`}
                    >
                      {st.replaceAll("_", " ")}
                    </button>
                  );
                },
              )}
            </div>
          </SurfaceCard>

          <SurfaceCard elevation="raised" padding="md" className="space-y-3 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <LocateFixed className="h-4 w-4 text-primary" aria-hidden="true" />
                <span className="text-[13px] font-semibold text-foreground">
                  Consent-Gated Live GPS Telemetry
                </span>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={trackingConsent}
                  onChange={(e) => void handleConsentToggle(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                Active-duty GPS consent enabled
              </label>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="text-[12px] text-text-secondary">
                Manual check-in latitude
                <input
                  type="number"
                  step="0.0001"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                  className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
                />
              </label>
              <label className="text-[12px] text-text-secondary">
                Manual check-in longitude
                <input
                  type="number"
                  step="0.0001"
                  value={manualLng}
                  onChange={(e) => setManualLng(e.target.value)}
                  className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
                />
              </label>
              <label className="text-[12px] text-text-secondary">
                Accuracy (m)
                <input
                  type="number"
                  step="1"
                  value={manualAccuracy}
                  onChange={(e) => setManualAccuracy(e.target.value)}
                  className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
                />
              </label>
            </div>

            {realtime.socketState !== "connected" && (
              <p className="text-[12px] text-warning">
                Live GPS connection is {realtime.socketState}. Reconnect to stream live position updates to command officers.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!trackingConsent}
                onClick={handleCaptureBrowserGpsOnce}
                className="gs-btn-primary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:cursor-not-allowed disabled:opacity-50"
              >
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                Capture Browser GPS
              </button>
              <button
                type="button"
                disabled={!trackingConsent}
                onClick={() => void handleManualPing()}
                className="gs-btn-secondary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                Send Manual Check-In
              </button>
              <button
                type="button"
                disabled={!trackingConsent}
                onClick={() => {
                  if (
                    !watchEnabled &&
                    (typeof navigator === "undefined" || !navigator.geolocation)
                  ) {
                    setLastGpsAck(
                      "Browser geolocation unsupported; use manual check-in.",
                    );
                    return;
                  }
                  setWatchEnabled((prev) => !prev);
                }}
                className="gs-btn-secondary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                {watchEnabled ? "Stop Browser GPS Stream" : "Stream Browser GPS"}
              </button>
            </div>

            {lastGpsAck ? (
              <p className="text-[12px] text-text-secondary">{lastGpsAck}</p>
            ) : null}
            {liveSelfLocation ? (
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
                {(() => {
                  const ageSeconds = Math.max(
                    0,
                    Math.round((nowTickMs - Date.parse(liveSelfLocation.recordedAt)) / 1000),
                  );
                  const isStaleNow =
                    liveSelfLocation.isStale ||
                    (Number.isFinite(ageSeconds) && ageSeconds > 90);
                  return (
                    <StatusBadge tone={isStaleNow ? "warning" : "success"}>
                      {isStaleNow ? `Stale GPS (${ageSeconds}s old)` : "Live GPS"}
                    </StatusBadge>
                  );
                })()}
                <span className="font-mono gs-tabular">
                  {liveSelfLocation.latitude.toFixed(5)},{" "}
                  {liveSelfLocation.longitude.toFixed(5)} ·{" "}
                  {new Date(liveSelfLocation.recordedAt).toLocaleTimeString()}
                </span>
              </div>
            ) : null}
            {reverseGeo ? (
              <p className="text-[11px] text-text-secondary">
                Identified Sector: <strong className="text-foreground">{reverseGeo.villageName}</strong> ·{" "}
                {reverseGeo.districtName} · <strong className="text-primary">{reverseGeo.divisionName}</strong>{" "}
                ({reverseGeo.source}, {new Date(reverseGeo.recordedAtIso).toLocaleTimeString()})
              </p>
            ) : null}
          </SurfaceCard>
        </div>
      ) : null}

      {section !== "history" ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-foreground">
                Active Assignments ({activeAssignments.length})
              </h2>
            </div>
          </div>

          {effectiveLoading ? (
            <p className="text-[13px] text-text-secondary">Loading assignments...</p>
          ) : effectiveAssignmentsError ? (
            <div className="gs-surface-soft rounded-xl p-3.5 space-y-2">
              <p className="text-[13px] font-medium text-danger">
                {effectiveAssignmentsError}
              </p>
              <button
                type="button"
                onClick={() => void loadResponderData()}
                className="gs-btn-secondary rounded-xl px-3 py-1.5 text-[12px] font-medium"
              >
                Retry
              </button>
            </div>
          ) : activeAssignments.length === 0 ? (
            <p className="text-[13px] text-text-secondary">
              {isDemo
                ? "Demo Mode: live assignment dispatches are shown for authenticated Responder sessions."
                : "No active assignments right now. Stay AVAILABLE to receive officer dispatches."}
            </p>
          ) : (
            <div className="space-y-3">
              {activeAssignments.map((assignment) => (
                <div
                  key={assignment.id}
                  className="rounded-lg border border-border bg-surface-secondary/40 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[14px] font-semibold text-foreground">
                        {assignment.incident?.title ?? `Incident ${assignment.incidentId}`}
                      </p>
                      <p className="text-[12px] text-text-secondary">
                        {assignment.incident?.village ?? "Village N/A"},{" "}
                        {assignment.incident?.district ?? "Odisha"} · Risk:{" "}
                        {assignment.incident?.riskLevel ?? "MEDIUM"} · Coords:{" "}
                        {assignment.incident
                          ? `${assignment.incident.latitude.toFixed(4)}, ${assignment.incident.longitude.toFixed(4)}`
                          : "N/A"}
                      </p>
                    </div>
                    <StatusBadge tone="info">{assignment.status}</StatusBadge>
                  </div>

                  {assignment.instructions ? (
                    <p className="text-[13px] text-foreground">
                      <span className="font-medium">Officer instructions:</span>{" "}
                      {assignment.instructions}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    {assignment.status === "PENDING" ? (
                      <>
                        <button
                          type="button"
                          disabled={busyActionId !== null}
                          onClick={() =>
                            void handleAssignmentAction(assignment, "ACCEPTED")
                          }
                          className="gs-btn-primary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Accept Dispatch
                        </button>
                        <button
                          type="button"
                          disabled={busyActionId !== null}
                          onClick={() => setPendingRejectAssignment(assignment)}
                          className="gs-btn-secondary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium text-danger disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject (Trigger Reassessment)
                        </button>
                      </>
                    ) : null}

                    {assignment.status === "ACCEPTED" ? (
                      <button
                        type="button"
                        disabled={busyActionId !== null}
                        onClick={() =>
                          void handleAssignmentAction(assignment, "EN_ROUTE")
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-medium text-white hover:bg-primary-hover disabled:opacity-60"
                      >
                        Mark En Route
                      </button>
                    ) : null}

                    {assignment.status === "EN_ROUTE" ? (
                      <button
                        type="button"
                        disabled={busyActionId !== null}
                        onClick={() =>
                          void handleAssignmentAction(assignment, "ON_SITE")
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-medium text-white hover:bg-primary-hover disabled:opacity-60"
                      >
                        Confirm Arrival (On Site)
                      </button>
                    ) : null}

                    {assignment.status === "ON_SITE" ? (
                      <button
                        type="button"
                        disabled={busyActionId !== null}
                        onClick={() =>
                          void handleAssignmentAction(assignment, "COMPLETED")
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-medium text-white hover:bg-primary-hover disabled:opacity-60"
                      >
                        Complete Field Response
                      </button>
                    ) : null}

                    {assignment.incident ? (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${assignment.incident.latitude},${assignment.incident.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="gs-btn-secondary inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Open Navigation
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      ) : null}

      {section === "overview" ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Report Road Obstruction (Triggers Officer Reassessment)
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="text-[12px] text-text-secondary">
              Severity
              <select
                value={obstructionSeverity}
                onChange={(e) =>
                  setObstructionSeverity(
                    e.target.value as "low" | "moderate" | "high" | "blocking",
                  )
                }
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              >
                <option value="blocking">Blocking</option>
                <option value="high">High</option>
                <option value="moderate">Moderate</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label className="text-[12px] text-text-secondary sm:col-span-3">
              Obstruction description
              <input
                type="text"
                placeholder="e.g., Fallen sal tree blocking Chandaka forest track"
                value={obstructionDesc}
                onChange={(e) => setObstructionDesc(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busyActionId === "obstruction"}
              onClick={() => void handleReportObstruction()}
              className="gs-btn-secondary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-medium disabled:opacity-60"
            >
              Report Road Obstruction
            </button>
            {obstructionStatus ? (
              <span className="text-[12px] text-text-secondary">
                {obstructionStatus}
              </span>
            ) : null}
          </div>
        </SurfaceCard>
      ) : null}

      {section !== "history" && activeAssignments.length > 0 ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Upload Field Observation
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="text-[12px] text-text-secondary">
              Assignment
              <select
                value={obsAssignmentId || activeAssignments[0]?.id || ""}
                onChange={(e) => setObsAssignmentId(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[12px] text-foreground"
              >
                {activeAssignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.incident?.title ?? a.incidentId}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-[12px] text-text-secondary">
              Observation Tag
              <select
                value={obsTag}
                onChange={(e) => setObsTag(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[12px] text-foreground"
              >
                <option value="HERD_CONFIRMED">Herd Confirmed</option>
                <option value="DIRECTION_SHIFT">Direction Shift</option>
                <option value="SAFE_CORRIDOR">Safe Passage Guided</option>
                <option value="PERIMETER_CLEAR">Perimeter Clear</option>
              </select>
            </label>

            <label className="text-[12px] text-text-secondary">
              Observed Elephants (opt.)
              <input
                type="number"
                min={0}
                max={500}
                placeholder="e.g. 6"
                value={obsCount}
                onChange={(e) => setObsCount(e.target.value)}
                className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
              />
            </label>

            <label className="text-[12px] text-text-secondary">
              Field Photo (opt.)
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setObsPhoto(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full text-[11px] text-text-secondary"
              />
            </label>
          </div>

          <label className="block text-[12px] text-text-secondary">
            Field Observation Note
            <input
              type="text"
              placeholder="e.g., 5 adult elephants moving east toward forest buffer, villagers alerted."
              value={obsNote}
              onChange={(e) => setObsNote(e.target.value)}
              className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busyActionId === "observation" || isDemo}
              onClick={async () => {
                const targetId = obsAssignmentId || activeAssignments[0]?.id;
                if (!targetId || obsNote.trim().length < 5) {
                  setObsStatus("Enter at least 5 characters in the observation note.");
                  return;
                }
                setBusyActionId("observation");
                setObsStatus(null);
                try {
                  const form = new FormData();
                  form.append("observationNote", obsNote.trim());
                  form.append("conditionTag", obsTag);
                  if (obsCount.trim()) {
                    form.append("observedElephantCount", obsCount.trim());
                  }
                  if (obsPhoto) {
                    form.append("file", obsPhoto);
                  }
                  const res = await fetch(
                    API_ENDPOINTS.assignments.observations(targetId),
                    {
                      method: "POST",
                      credentials: "include",
                      body: form,
                    },
                  );
                  const data = (await res.json().catch(() => null)) as {
                    success?: boolean;
                    message?: string;
                  } | null;
                  if (res.ok && data?.success) {
                    setObsStatus("Field observation uploaded and broadcast to command.");
                    setObsNote("");
                    setObsCount("");
                    setObsPhoto(null);
                  } else {
                    setObsStatus(data?.message ?? "Failed to upload observation.");
                  }
                } finally {
                  setBusyActionId(null);
                }
              }}
              className="gs-btn-primary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-medium disabled:opacity-60"
            >
              {busyActionId === "observation"
                ? "Uploading..."
                : "Upload Field Observation"}
            </button>
            {obsStatus ? (
              <span className="text-[12px] text-text-secondary">{obsStatus}</span>
            ) : null}
          </div>
        </SurfaceCard>
      ) : null}

      {section !== "assignments" ? (
        <SurfaceCard elevation="raised" padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-foreground">
              Assignment History ({pastAssignments.length})
            </h2>
          </div>

          {pastAssignments.length === 0 ? (
            <p className="text-[13px] text-text-secondary">
              No completed, rejected, or cancelled dispatches recorded yet.
            </p>
          ) : (
            <div className="space-y-2">
              {pastAssignments.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-[13px]"
                >
                  <div>
                    <span className="font-medium text-foreground">
                      {item.incident?.title ?? item.incidentId}
                    </span>
                    <span className="ml-2 text-text-secondary">
                      {item.incident?.village ?? ""} ·{" "}
                      {new Date(item.updatedAt).toLocaleString()}
                    </span>
                  </div>
                  <StatusBadge
                    tone={
                      item.status === "COMPLETED"
                        ? "success"
                        : item.status === "REJECTED"
                          ? "critical"
                          : "neutral"
                    }
                  >
                    {item.status}
                  </StatusBadge>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      ) : null}
      <ActionConfirmationDialog
        open={Boolean(pendingRejectAssignment)}
        title="Reject Dispatch Assignment"
        description={`Rejecting "${pendingRejectAssignment?.incident?.title ?? pendingRejectAssignment?.incidentId ?? "assignment"}" notifies command to reassess alternate field responders.`}
        confirmLabel="Confirm Rejection"
        confirmTone="danger"
        requireNote
        noteLabel="Reason for rejecting dispatch"
        notePlaceholder="Explain terrain, distance, or unit availability constraint..."
        isDemo={isDemo}
        onCancel={() => setPendingRejectAssignment(null)}
        onConfirm={async (note) => {
          if (!pendingRejectAssignment) return;
          const target = pendingRejectAssignment;
          setPendingRejectAssignment(null);
          await handleAssignmentAction(target, "REJECTED", note);
        }}
      />
    </div>
  );
}
