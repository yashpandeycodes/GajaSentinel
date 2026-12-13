"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
import type { AuthSession, AuthenticationStatus, ConnectionStatus } from "@/types";

export interface LiveResponderLocation {
  responderId: string;
  divisionId: string;
  assignmentId?: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  speedMps?: number;
  headingDeg?: number;
  recordedAt: string;
  trackingStatus: "active" | "paused" | "arriving";
  isStale: boolean;
}

export interface LiveResponderStatus {
  responderId: string;
  divisionId: string;
  previousStatus?: string;
  status: "available" | "dispatched" | "on_scene" | "unavailable" | "offline";
  isOnline: boolean;
  lastSeenAt: string;
  reason?: string;
}

export interface LiveAiPlanEvent {
  eventId: string;
  timestamp: string;
  planId: string;
  incidentId: string;
  divisionId: string;
  requiresOfficerApproval: boolean;
  triggerReason: string;
  recommendedCandidates: Array<{
    responderId: string;
    teamName: string;
    suitabilityScore: number;
    distanceMeters: number;
    estimatedTravelMinutes: number;
    isStraightLineApprox: boolean;
    reasons: string[];
  }>;
}

export interface LiveGeofenceTransition {
  eventId: string;
  timestamp: string;
  zoneId: string;
  zoneName: string;
  zoneType?: string;
  entityType: "responder" | "incident";
  entityId: string;
  transition: "entered" | "exited";
  requiresOfficerReview?: boolean;
}

export interface LiveRouteObstruction {
  eventId: string;
  timestamp: string;
  incidentId?: string;
  assignmentId?: string;
  reportedByUserId?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  severity: "low" | "moderate" | "high" | "blocking";
  description: string;
}

export interface SocketAckResult {
  ok: boolean;
  errorCode?: string;
  message?: string;
  deduplicated?: boolean;
  data?: unknown;
}

interface UseRealtimeSocketClientParams {
  status: AuthenticationStatus;
  session: AuthSession | null;
  onConnectionStatusChange: (status: ConnectionStatus) => void;
  onCitizenRefreshRequested: () => void;
  onOperationsRefreshRequested: () => void;
}

function makeClientEventId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function showDesktopNotification(
  title: string,
  body: string,
  tag?: string,
): void {
  try {
    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      new Notification(title, {
        body,
        ...(tag ? { tag } : {}),
      });
    }
  } catch {
    // Non-blocking fallback when Notification constructor is restricted
  }
}

export function useRealtimeSocketClient({
  status,
  session,
  onConnectionStatusChange,
  onCitizenRefreshRequested,
  onOperationsRefreshRequested,
}: UseRealtimeSocketClientParams) {
  const socketRef = useRef<Socket | null>(null);
  const divisionIdRef = useRef<string>("Odisha Forest Division");
  const lastEventAtRef = useRef<string | null>(null);
  const hasConnectedBeforeRef = useRef<boolean>(false);
  const refreshCitizenRef = useRef(onCitizenRefreshRequested);
  const refreshOpsRef = useRef(onOperationsRefreshRequested);
  const statusChangeRef = useRef(onConnectionStatusChange);

  useEffect(() => {
    refreshCitizenRef.current = onCitizenRefreshRequested;
    refreshOpsRef.current = onOperationsRefreshRequested;
    statusChangeRef.current = onConnectionStatusChange;
  }, [onCitizenRefreshRequested, onOperationsRefreshRequested, onConnectionStatusChange]);

  const [socketState, setSocketState] = useState<ConnectionStatus>("standby");
  const [divisionId, setDivisionId] = useState<string>("Odisha Forest Division");
  const [responderLocations, setResponderLocations] = useState<
    Record<string, LiveResponderLocation>
  >({});
  const [responderStatuses, setResponderStatuses] = useState<
    Record<string, LiveResponderStatus>
  >({});
  const [aiPlanEvents, setAiPlanEvents] = useState<LiveAiPlanEvent[]>([]);
  const [geofenceTransitions, setGeofenceTransitions] = useState<
    LiveGeofenceTransition[]
  >([]);
  const [routeObstructions, setRouteObstructions] = useState<
    LiveRouteObstruction[]
  >([]);
  const [lastAssignmentSignalAt, setLastAssignmentSignalAt] = useState<number>(0);

  const isRealtimeEligible =
    status === "authenticated" && Boolean(session) && !session?.isDemo;

  useEffect(() => {
    if (!isRealtimeEligible || !session) {
      statusChangeRef.current("standby");
      return;
    }

    let cancelled = false;
    let activeSocket: Socket | null = null;
    let citizenTimer: ReturnType<typeof setTimeout> | null = null;
    let opsTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleCitizenRefresh = () => {
      if (citizenTimer) clearTimeout(citizenTimer);
      citizenTimer = setTimeout(() => {
        refreshCitizenRef.current();
      }, 250);
    };

    const scheduleOperationsRefresh = () => {
      if (opsTimer) clearTimeout(opsTimer);
      opsTimer = setTimeout(() => {
        refreshOpsRef.current();
      }, 250);
    };

    const recordEventTime = (ts?: unknown) => {
      if (typeof ts === "string" && ts.length > 0) {
        lastEventAtRef.current = ts;
      } else {
        lastEventAtRef.current = new Date().toISOString();
      }
    };

    const handleDomainEvent = (eventName: string, payload: Record<string, unknown>) => {
      recordEventTime(payload.timestamp);

      switch (eventName) {
        case "responder:location:broadcast": {
          const loc = payload as unknown as LiveResponderLocation;
          if (loc.responderId) {
            setResponderLocations((prev) => ({
              ...prev,
              [loc.responderId]: loc,
            }));
          }
          break;
        }
        case "responder:status:changed": {
          const st = payload as unknown as LiveResponderStatus;
          if (st.responderId) {
            setResponderStatuses((prev) => ({
              ...prev,
              [st.responderId]: st,
            }));
          }
          if (session.user.role === "OFFICER") {
            scheduleOperationsRefresh();
          }
          break;
        }
        case "ai:plan:generated":
        case "ai:plan:revised": {
          const plan = payload as unknown as LiveAiPlanEvent;
          setAiPlanEvents((prev) => [plan, ...prev].slice(0, 12));
          break;
        }
        case "geofence:transition": {
          const transition = payload as unknown as LiveGeofenceTransition;
          setGeofenceTransitions((prev) => [transition, ...prev].slice(0, 20));
          break;
        }
        case "route:obstruction:broadcast": {
          const obstruction = payload as unknown as LiveRouteObstruction;
          setRouteObstructions((prev) => [obstruction, ...prev].slice(0, 15));
          if (session.user.role === "OFFICER") {
            scheduleOperationsRefresh();
          }
          break;
        }
        case "incident:verified": {
          if (session.user.role === "CITIZEN") {
            scheduleCitizenRefresh();
          } else if (session.user.role === "OFFICER") {
            scheduleOperationsRefresh();
          }
          break;
        }
        case "alert:published": {
          if (session.user.role === "CITIZEN") {
            scheduleCitizenRefresh();
          } else if (session.user.role === "OFFICER") {
            scheduleOperationsRefresh();
          }
          if (payload.severity === "urgent") {
            const title =
              typeof payload.title === "string" && payload.title.length > 0
                ? payload.title
                : "Urgent Elephant Safety Alert";
            const body =
              typeof payload.message === "string"
                ? payload.message
                : "Immediate safety advisory published for your division.";
            const tag =
              typeof payload.alertId === "string"
                ? `alert-${payload.alertId}`
                : undefined;
            showDesktopNotification(title, body, tag);
          }
          break;
        }
        case "notification:new": {
          if (session.user.role === "CITIZEN") {
            scheduleCitizenRefresh();
          } else {
            scheduleOperationsRefresh();
          }
          if (
            payload.severity === "warning" ||
            payload.severity === "critical"
          ) {
            const title =
              typeof payload.title === "string" && payload.title.length > 0
                ? payload.title
                : "GajaSentinel Operational Alert";
            const body =
              typeof payload.body === "string"
                ? payload.body
                : "New priority notification received.";
            const tag =
              typeof payload.notificationId === "string"
                ? `notif-${payload.notificationId}`
                : undefined;
            showDesktopNotification(title, body, tag);
          }
          break;
        }
        case "incident:cluster:updated": {
          if (
            session.user.role === "OFFICER" ||
            session.user.role === "ADMIN"
          ) {
            scheduleOperationsRefresh();
          }
          break;
        }
        case "sighting:created":
        case "incident:created":
        case "incident:updated": {
          if (session.user.role === "OFFICER") {
            scheduleOperationsRefresh();
          }
          break;
        }
        case "assignment:created":
        case "assignment:updated": {
          setLastAssignmentSignalAt(Date.now());
          if (session.user.role === "OFFICER") {
            scheduleOperationsRefresh();
          }
          break;
        }
      }
    };

    async function connectSocket() {
      try {
        const res = await fetch(API_ENDPOINTS.auth.socketToken, {
          credentials: "include",
          cache: "no-store",
        });

        if (!res.ok) {
          if (!cancelled) {
            setSocketState("offline");
            statusChangeRef.current("offline");
          }
          return;
        }

        const data = (await res.json()) as {
          success?: boolean;
          token?: string;
          realtimeUrl?: string;
          user?: { divisionId?: string };
        };

        if (!data.token || cancelled) {
          if (!cancelled) {
            setSocketState("offline");
            statusChangeRef.current("offline");
          }
          return;
        }

        const resolvedDivision =
          data.user?.divisionId?.trim() || "Odisha Forest Division";
        divisionIdRef.current = resolvedDivision;
        setDivisionId(resolvedDivision);

        const targetUrl =
          data.realtimeUrl ||
          process.env.NEXT_PUBLIC_REALTIME_URL ||
          "http://localhost:4000";

        const socket = io(targetUrl, {
          auth: { token: data.token },
          transports: ["websocket", "polling"],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 1500,
          reconnectionDelayMax: 8000,
          timeout: 5000,
        });

        activeSocket = socket;
        socketRef.current = socket;

        socket.on("connect", () => {
          if (cancelled) return;
          setSocketState("connected");
          statusChangeRef.current("connected");
          if (!lastEventAtRef.current) {
            lastEventAtRef.current = new Date().toISOString();
          }

          if (hasConnectedBeforeRef.current) {
            socket.emit(
              "events:recover",
              {
                room: `division:${divisionIdRef.current}`,
                sinceTimestamp:
                  lastEventAtRef.current ?? new Date().toISOString(),
                limit: 50,
              },
              (ack: {
                ok?: boolean;
                data?: {
                  events?: Array<{
                    eventName?: string;
                    payload?: Record<string, unknown>;
                  }>;
                };
              }) => {
                const recovered = ack?.data?.events;
                if (ack?.ok && Array.isArray(recovered)) {
                  for (const item of recovered) {
                    if (item.eventName && item.payload) {
                      handleDomainEvent(item.eventName, item.payload);
                    }
                  }
                }
              },
            );
          }

          hasConnectedBeforeRef.current = true;
        });

        socket.on("disconnect", () => {
          if (cancelled) return;
          setSocketState("degraded");
          statusChangeRef.current("degraded");
        });

        socket.on("connect_error", () => {
          if (cancelled) return;
          setSocketState("offline");
          statusChangeRef.current("offline");
        });

        const watchedEvents = [
          "sighting:created",
          "incident:created",
          "incident:verified",
          "incident:updated",
          "incident:cluster:updated",
          "responder:location:broadcast",
          "responder:status:changed",
          "assignment:created",
          "assignment:updated",
          "ai:plan:generated",
          "ai:plan:revised",
          "geofence:transition",
          "route:obstruction:broadcast",
          "alert:published",
          "notification:new",
        ] as const;

        for (const eventName of watchedEvents) {
          socket.on(eventName, (payload: Record<string, unknown>) => {
            if (!cancelled && payload) {
              handleDomainEvent(eventName, payload);
            }
          });
        }
      } catch {
        if (!cancelled) {
          setSocketState("offline");
          statusChangeRef.current("offline");
        }
      }
    }

    void connectSocket();

    return () => {
      cancelled = true;
      if (citizenTimer) clearTimeout(citizenTimer);
      if (opsTimer) clearTimeout(opsTimer);
      if (activeSocket) {
        activeSocket.disconnect();
      }
      if (socketRef.current === activeSocket) {
        socketRef.current = null;
      }
      hasConnectedBeforeRef.current = false;
    };
  }, [isRealtimeEligible, session]);

  const emitWithAck = useCallback(
    (event: string, payload: Record<string, unknown>): Promise<SocketAckResult> => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        return Promise.resolve({
          ok: false,
          errorCode: "OFFLINE",
          message:
            "Real-time server is disconnected. Verify NEXT_PUBLIC_REALTIME_URL and the Member 3 Socket.IO service status.",
        });
      }

      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          resolve({
            ok: false,
            errorCode: "TIMEOUT",
            message: "Real-time server acknowledgement timed out.",
          });
        }, 4500);

        socket.emit(event, payload, (ack?: SocketAckResult) => {
          clearTimeout(timer);
          resolve(
            ack ?? {
              ok: true,
              message: "Delivered",
            },
          );
        });
      });
    },
    [],
  );

  const emitLocationUpdate = useCallback(
    (input: {
      latitude: number;
      longitude: number;
      accuracyMeters: number;
      recordedAt?: string;
      assignmentId?: string;
      trackingStatus: "active" | "paused" | "arriving";
      speedMps?: number;
      headingDeg?: number;
    }) => {
      const now = new Date().toISOString();
      return emitWithAck("responder:location:update", {
        eventId: makeClientEventId("gps"),
        timestamp: now,
        recordedAt: input.recordedAt ?? now,
        latitude: input.latitude,
        longitude: input.longitude,
        accuracyMeters: input.accuracyMeters,
        trackingStatus: input.trackingStatus,
        ...(input.assignmentId ? { assignmentId: input.assignmentId } : {}),
        ...(typeof input.speedMps === "number" ? { speedMps: input.speedMps } : {}),
        ...(typeof input.headingDeg === "number"
          ? { headingDeg: input.headingDeg }
          : {}),
      });
    },
    [emitWithAck],
  );

  const emitResponderStatus = useCallback(
    (input: {
      status: "available" | "dispatched" | "on_scene" | "unavailable" | "offline";
      activeDuty: boolean;
      trackingConsent: boolean;
      reason?: string;
    }) => {
      return emitWithAck("responder:status:update", {
        eventId: makeClientEventId("status"),
        timestamp: new Date().toISOString(),
        status: input.status,
        activeDuty: input.activeDuty,
        trackingConsent: input.trackingConsent,
        ...(input.reason ? { reason: input.reason } : {}),
      });
    },
    [emitWithAck],
  );

  const emitRouteObstruction = useCallback(
    (input: {
      incidentId?: string;
      assignmentId?: string;
      latitude: number;
      longitude: number;
      radiusMeters?: number;
      severity: "low" | "moderate" | "high" | "blocking";
      description: string;
    }) => {
      return emitWithAck("route:obstruction:reported", {
        eventId: makeClientEventId("obstr"),
        timestamp: new Date().toISOString(),
        latitude: input.latitude,
        longitude: input.longitude,
        radiusMeters: input.radiusMeters ?? 250,
        severity: input.severity,
        description: input.description,
        ...(input.incidentId ? { incidentId: input.incidentId } : {}),
        ...(input.assignmentId ? { assignmentId: input.assignmentId } : {}),
      });
    },
    [emitWithAck],
  );

  const emitAssignmentLifecycle = useCallback(
    (
      event: "assignment:accepted" | "assignment:rejected" | "responder:arrived",
      input: { assignmentId: string; incidentId: string; reason?: string },
    ) => {
      return emitWithAck(event, {
        eventId: makeClientEventId("assign"),
        timestamp: new Date().toISOString(),
        assignmentId: input.assignmentId,
        incidentId: input.incidentId,
        ...(input.reason ? { reason: input.reason } : {}),
      });
    },
    [emitWithAck],
  );

  return {
    socketState: isRealtimeEligible ? socketState : ("standby" as ConnectionStatus),
    divisionId,
    responderLocations,
    responderStatuses,
    aiPlanEvents,
    geofenceTransitions,
    routeObstructions,
    lastAssignmentSignalAt,
    emitLocationUpdate,
    emitResponderStatus,
    emitRouteObstruction,
    emitAssignmentLifecycle,
  };
}
