"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useCitizen } from "@/hooks/use-citizen";
import { useOperations } from "@/hooks/use-operations";
import {
  useRealtimeSocketClient,
  type LiveAiPlanEvent,
  type LiveGeofenceTransition,
  type LiveResponderLocation,
  type LiveResponderStatus,
  type LiveRouteObstruction,
  type SocketAckResult,
} from "@/hooks/use-realtime-socket";
import { useShell } from "@/hooks/use-shell";
import type { ConnectionStatus } from "@/types";

export interface RealtimeContextValue {
  socketState: ConnectionStatus;
  divisionId: string;
  responderLocations: Record<string, LiveResponderLocation>;
  responderStatuses: Record<string, LiveResponderStatus>;
  aiPlanEvents: readonly LiveAiPlanEvent[];
  geofenceTransitions: readonly LiveGeofenceTransition[];
  routeObstructions: readonly LiveRouteObstruction[];
  lastAssignmentSignalAt: number;
  emitLocationUpdate: (input: {
    latitude: number;
    longitude: number;
    accuracyMeters: number;
    recordedAt?: string;
    assignmentId?: string;
    trackingStatus: "active" | "paused" | "arriving";
    speedMps?: number;
    headingDeg?: number;
  }) => Promise<SocketAckResult>;
  emitResponderStatus: (input: {
    status: "available" | "dispatched" | "on_scene" | "unavailable" | "offline";
    activeDuty: boolean;
    trackingConsent: boolean;
    reason?: string;
  }) => Promise<SocketAckResult>;
  emitRouteObstruction: (input: {
    incidentId?: string;
    assignmentId?: string;
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    severity: "low" | "moderate" | "high" | "blocking";
    description: string;
  }) => Promise<SocketAckResult>;
  emitAssignmentLifecycle: (
    event: "assignment:accepted" | "assignment:rejected" | "responder:arrived",
    input: { assignmentId: string; incidentId: string; reason?: string },
  ) => Promise<SocketAckResult>;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { session, status } = useAuth();
  const { refreshData } = useCitizen();
  const { refreshWorkspace } = useOperations();
  const { setConnectionStatus } = useShell();

  const realtime = useRealtimeSocketClient({
    status,
    session,
    onConnectionStatusChange: setConnectionStatus,
    onCitizenRefreshRequested: () => {
      void refreshData();
    },
    onOperationsRefreshRequested: () => {
      void refreshWorkspace();
    },
  });

  return (
    <RealtimeContext.Provider value={realtime}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime(): RealtimeContextValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) {
    throw new Error("useRealtime must be used inside <RealtimeProvider>.");
  }
  return ctx;
}
