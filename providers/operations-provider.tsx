"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/hooks/use-auth";
import type {
  OperationsServiceError,
  OperationsServiceResult,
} from "@/lib/operations/contracts";
import { getOperationsAdapter } from "@/lib/operations/operations-service";
import type {
  CitizenSighting,
  Incident,
  IncidentEvent,
  IncidentPriority,
  LogIncidentDraft,
  OfficerVerificationStatus,
  OperationalStatus,
  RelatedSightingStatus,
  ResponderSummary,
} from "@/types";

export interface OperationsContextValue {
  incidents: readonly Incident[];
  sightings: readonly CitizenSighting[];
  responders: readonly ResponderSummary[];
  events: readonly IncidentEvent[];
  loading: boolean;
  error: OperationsServiceError | null;
  isDemoData: boolean;
  refreshWorkspace: () => Promise<void>;
  getIncidentByIdOrCode: (idOrCode: string) => Incident | undefined;
  getSightingsForIncident: (incident: Incident) => readonly CitizenSighting[];
  getEventsForIncident: (incidentId: string) => readonly IncidentEvent[];
  updateVerificationStatus: (params: {
    incidentId: string;
    verificationStatus: OfficerVerificationStatus;
    note?: string;
  }) => Promise<OperationsServiceResult<Incident>>;
  updatePriority: (params: {
    incidentId: string;
    priority: IncidentPriority;
  }) => Promise<OperationsServiceResult<Incident>>;
  updateOperationalStatus: (params: {
    incidentId: string;
    operationalStatus: OperationalStatus;
    resolutionNote?: string;
  }) => Promise<OperationsServiceResult<Incident>>;
  assignResponder: (params: {
    incidentId: string;
    responderId: string;
    instructions: string;
  }) => Promise<OperationsServiceResult<Incident>>;
  updateRelatedSighting: (params: {
    incidentId: string;
    relatedSightingId: string;
    status: Exclude<RelatedSightingStatus, "SUGGESTED">;
  }) => Promise<OperationsServiceResult<Incident>>;
  requestDemoAssessmentPreview: (
    incidentId: string,
  ) => Promise<OperationsServiceResult<Incident>>;
  createOfficerIncident: (
    draft: LogIncidentDraft,
  ) => Promise<OperationsServiceResult<Incident>>;
}

export const OperationsContext = createContext<OperationsContextValue | null>(
  null,
);

export function OperationsProvider({ children }: { children: ReactNode }) {
  const { session, status } = useAuth();
  const [incidents, setIncidents] = useState<readonly Incident[]>([]);
  const [sightings, setSightings] = useState<readonly CitizenSighting[]>([]);
  const [responders, setResponders] = useState<readonly ResponderSummary[]>([]);
  const [events, setEvents] = useState<readonly IncidentEvent[]>([]);
  const [loadedSessionKey, setLoadedSessionKey] = useState<string | null>(null);
  const [manualLoading, setManualLoading] = useState(false);
  const [error, setError] = useState<OperationsServiceError | null>(null);

  const isOfficerAuthenticated =
    status === "authenticated" && session?.user.role === "OFFICER";
  const currentSessionKey =
    isOfficerAuthenticated && session
      ? `${session.user.id}:${session.isDemo ? "demo" : "real"}`
      : null;

  const applySnapshot = useCallback(async () => {
    if (!session || session.user.role !== "OFFICER") return;

    const adapter = getOperationsAdapter(session);
    const result = await adapter.loadWorkspace();
    if (result.ok) {
      setIncidents(result.data.incidents);
      setSightings(result.data.sightings);
      setResponders(result.data.responders);
      setEvents(result.data.events);
      setError(null);
    } else {
      setIncidents([]);
      setSightings([]);
      setResponders([]);
      setEvents([]);
      setError(result.error);
    }
  }, [session]);

  const refreshWorkspace = useCallback(async () => {
    if (!session || session.user.role !== "OFFICER") return;
    setManualLoading(true);
    await applySnapshot();
    setLoadedSessionKey(`${session.user.id}:${session.isDemo ? "demo" : "real"}`);
    setManualLoading(false);
  }, [applySnapshot, session]);

  useEffect(() => {
    if (!isOfficerAuthenticated || !session || !currentSessionKey) {
      return;
    }

    let active = true;

    async function hydrate() {
      if (!session || !currentSessionKey) return;
      const adapter = getOperationsAdapter(session);
      const result = await adapter.loadWorkspace();
      if (!active) return;

      if (result.ok) {
        setIncidents(result.data.incidents);
        setSightings(result.data.sightings);
        setResponders(result.data.responders);
        setEvents(result.data.events);
        setError(null);
      } else {
        setIncidents([]);
        setSightings([]);
        setResponders([]);
        setEvents([]);
        setError(result.error);
      }
      setLoadedSessionKey(currentSessionKey);
    }

    void hydrate();
    return () => {
      active = false;
    };
  }, [currentSessionKey, isOfficerAuthenticated, session]);

  const mutateAndSync = useCallback(
    async (
      runMutation: () => Promise<OperationsServiceResult<Incident>>,
    ): Promise<OperationsServiceResult<Incident>> => {
      const result = await runMutation();
      if (result.ok) {
        await applySnapshot();
      }
      return result;
    },
    [applySnapshot],
  );

  const getIncidentByIdOrCode = useCallback(
    (idOrCode: string) => {
      const normalized = idOrCode.trim().toLowerCase();
      return incidents.find(
        (inc) =>
          inc.id.toLowerCase() === normalized ||
          inc.code.toLowerCase() === normalized,
      );
    },
    [incidents],
  );

  const getSightingsForIncident = useCallback(
    (incident: Incident) =>
      sightings.filter(
        (s) =>
          s.linkedIncidentId === incident.id ||
          incident.associatedReportIds.includes(s.id),
      ),
    [sightings],
  );

  const getEventsForIncident = useCallback(
    (incidentId: string) =>
      events.filter((e) => e.incidentId === incidentId),
    [events],
  );

  const updateVerificationStatus = useCallback(
    async (params: {
      incidentId: string;
      verificationStatus: OfficerVerificationStatus;
      note?: string;
    }) => {
      if (!session) {
        return {
          ok: false as const,
          error: {
            code: "UNAUTHENTICATED" as const,
            message: "Sign in as a Forest Officer to update verification.",
          },
        };
      }
      const adapter = getOperationsAdapter(session);
      return mutateAndSync(() =>
        adapter.updateVerificationStatus({
          ...params,
          actor: session.user,
        }),
      );
    },
    [mutateAndSync, session],
  );

  const updatePriority = useCallback(
    async (params: { incidentId: string; priority: IncidentPriority }) => {
      if (!session) {
        return {
          ok: false as const,
          error: {
            code: "UNAUTHENTICATED" as const,
            message: "Sign in as a Forest Officer to update priority.",
          },
        };
      }
      const adapter = getOperationsAdapter(session);
      return mutateAndSync(() =>
        adapter.updatePriority({
          ...params,
          actor: session.user,
        }),
      );
    },
    [mutateAndSync, session],
  );

  const updateOperationalStatus = useCallback(
    async (params: {
      incidentId: string;
      operationalStatus: OperationalStatus;
      resolutionNote?: string;
    }) => {
      if (!session) {
        return {
          ok: false as const,
          error: {
            code: "UNAUTHENTICATED" as const,
            message: "Sign in as a Forest Officer to update status.",
          },
        };
      }
      const adapter = getOperationsAdapter(session);
      return mutateAndSync(() =>
        adapter.updateOperationalStatus({
          ...params,
          actor: session.user,
        }),
      );
    },
    [mutateAndSync, session],
  );

  const assignResponder = useCallback(
    async (params: {
      incidentId: string;
      responderId: string;
      instructions: string;
    }) => {
      if (!session) {
        return {
          ok: false as const,
          error: {
            code: "UNAUTHENTICATED" as const,
            message: "Sign in as a Forest Officer to assign responders.",
          },
        };
      }
      const adapter = getOperationsAdapter(session);
      return mutateAndSync(() =>
        adapter.assignResponder({
          ...params,
          actor: session.user,
        }),
      );
    },
    [mutateAndSync, session],
  );

  const updateRelatedSighting = useCallback(
    async (params: {
      incidentId: string;
      relatedSightingId: string;
      status: Exclude<RelatedSightingStatus, "SUGGESTED">;
    }) => {
      if (!session) {
        return {
          ok: false as const,
          error: {
            code: "UNAUTHENTICATED" as const,
            message: "Sign in as a Forest Officer to update associations.",
          },
        };
      }
      const adapter = getOperationsAdapter(session);
      return mutateAndSync(() =>
        adapter.updateRelatedSighting({
          ...params,
          actor: session.user,
        }),
      );
    },
    [mutateAndSync, session],
  );

  const requestDemoAssessmentPreview = useCallback(
    async (incidentId: string) => {
      if (!session) {
        return {
          ok: false as const,
          error: {
            code: "UNAUTHENTICATED" as const,
            message: "Sign in as a Forest Officer to request assessment.",
          },
        };
      }
      const adapter = getOperationsAdapter(session);
      if (session.isDemo) {
        return mutateAndSync(() =>
          adapter.requestDemoAssessmentPreview({
            incidentId,
            actor: session.user,
          }),
        );
      }

      const result = await adapter.requestDemoAssessmentPreview({
        incidentId,
        actor: session.user,
      });
      if (result.ok) {
        setIncidents((prev) =>
          prev.map((inc) => (inc.id === result.data.id ? result.data : inc)),
        );
      }
      return result;
    },
    [mutateAndSync, session],
  );

  const createOfficerIncident = useCallback(
    async (draft: LogIncidentDraft) => {
      if (!session) {
        return {
          ok: false as const,
          error: {
            code: "UNAUTHENTICATED" as const,
            message: "Sign in as a Forest Officer to log an incident.",
          },
        };
      }
      const adapter = getOperationsAdapter(session);
      return mutateAndSync(() =>
        adapter.createOfficerIncident({
          draft,
          actor: session.user,
        }),
      );
    },
    [mutateAndSync, session],
  );

  const loading =
    manualLoading ||
    (isOfficerAuthenticated &&
      currentSessionKey !== null &&
      loadedSessionKey !== currentSessionKey);

  const value = useMemo<OperationsContextValue>(
    () => ({
      incidents: isOfficerAuthenticated ? incidents : [],
      sightings: isOfficerAuthenticated ? sightings : [],
      responders: isOfficerAuthenticated ? responders : [],
      events: isOfficerAuthenticated ? events : [],
      loading,
      error: isOfficerAuthenticated ? error : null,
      isDemoData: Boolean(session?.isDemo),
      refreshWorkspace,
      getIncidentByIdOrCode,
      getSightingsForIncident,
      getEventsForIncident,
      updateVerificationStatus,
      updatePriority,
      updateOperationalStatus,
      assignResponder,
      updateRelatedSighting,
      requestDemoAssessmentPreview,
      createOfficerIncident,
    }),
    [
      isOfficerAuthenticated,
      incidents,
      sightings,
      responders,
      events,
      loading,
      error,
      session?.isDemo,
      refreshWorkspace,
      getIncidentByIdOrCode,
      getSightingsForIncident,
      getEventsForIncident,
      updateVerificationStatus,
      updatePriority,
      updateOperationalStatus,
      assignResponder,
      updateRelatedSighting,
      requestDemoAssessmentPreview,
      createOfficerIncident,
    ],
  );

  return (
    <OperationsContext.Provider value={value}>
      {children}
    </OperationsContext.Provider>
  );
}
