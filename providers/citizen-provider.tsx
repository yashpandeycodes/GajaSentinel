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
import { getCitizenReportingAdapter } from "@/lib/citizen/citizen-service";
import type {
  CitizenServiceError,
  CitizenServiceResult,
} from "@/lib/citizen/contracts";
import type {
  SafetyAlert,
  SightingDraft,
  SightingReport,
  SubmissionResult,
} from "@/types";

export interface CitizenContextValue {
  reports: readonly SightingReport[];
  alerts: readonly SafetyAlert[];
  loading: boolean;
  error: CitizenServiceError | null;
  isDemoData: boolean;
  refreshData: () => Promise<void>;
  submitSighting: (
    draft: SightingDraft,
  ) => Promise<CitizenServiceResult<SubmissionResult>>;
  confirmAlertReceived: (
    alertId: string,
  ) => Promise<CitizenServiceResult<{ alertId: string; acknowledgedAtIso: string }>>;
}

export const CitizenContext = createContext<CitizenContextValue | null>(null);

export function CitizenProvider({ children }: { children: ReactNode }) {
  const { session, status } = useAuth();
  const [reports, setReports] = useState<readonly SightingReport[]>([]);
  const [alerts, setAlerts] = useState<readonly SafetyAlert[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [manualLoading, setManualLoading] = useState(false);
  const [error, setError] = useState<CitizenServiceError | null>(null);

  const isCitizenAuthenticated =
    status === "authenticated" && session?.user.role === "CITIZEN";
  const currentUserId = isCitizenAuthenticated ? session.user.id : null;

  const refreshData = useCallback(async () => {
    if (!session || session.user.role !== "CITIZEN") {
      return;
    }

    setManualLoading(true);
    setError(null);

    const adapter = getCitizenReportingAdapter(session);
    const [reportsRes, alertsRes] = await Promise.all([
      adapter.listMyReports(session.user),
      adapter.listSafetyAlerts(),
    ]);

    if (reportsRes.ok) {
      setReports(reportsRes.data);
    } else {
      setReports([]);
      setError(reportsRes.error);
    }

    if (alertsRes.ok) {
      setAlerts(alertsRes.data);
    } else {
      setAlerts([]);
    }

    setLoadedUserId(session.user.id);
    setManualLoading(false);
  }, [session]);

  useEffect(() => {
    if (!isCitizenAuthenticated || !session) {
      return;
    }

    let active = true;

    async function hydrateCitizenWorkspace() {
      if (!session) return;
      const adapter = getCitizenReportingAdapter(session);
      const [reportsRes, alertsRes] = await Promise.all([
        adapter.listMyReports(session.user),
        adapter.listSafetyAlerts(),
      ]);

      if (!active) return;

      if (reportsRes.ok) {
        setReports(reportsRes.data);
        setError(null);
      } else {
        setReports([]);
        setError(reportsRes.error);
      }

      if (alertsRes.ok) {
        setAlerts(alertsRes.data);
      } else {
        setAlerts([]);
      }

      setLoadedUserId(session.user.id);
    }

    void hydrateCitizenWorkspace();
    return () => {
      active = false;
    };
  }, [isCitizenAuthenticated, session]);

  const submitSighting = useCallback(
    async (
      draft: SightingDraft,
    ): Promise<CitizenServiceResult<SubmissionResult>> => {
      if (!session) {
        return {
          ok: false,
          error: {
            code: "UNAUTHENTICATED",
            message: "Sign in to submit a sighting report.",
          },
        };
      }

      const adapter = getCitizenReportingAdapter(session);
      const result = await adapter.submitSighting(draft, session.user);

      if (result.ok) {
        setReports((prev) => [result.data.report, ...prev]);
      }

      return result;
    },
    [session],
  );

  const confirmAlertReceived = useCallback(
    async (
      alertId: string,
    ): Promise<CitizenServiceResult<{ alertId: string; acknowledgedAtIso: string }>> => {
      if (!session) {
        return {
          ok: false,
          error: {
            code: "UNAUTHENTICATED",
            message: "Sign in to confirm alert receipt.",
          },
        };
      }

      const adapter = getCitizenReportingAdapter(session);
      if (adapter.confirmAlertReceived) {
        const res = await adapter.confirmAlertReceived(alertId);
        if (!res.ok) return res;
        setAlerts((prev) =>
          prev.map((a) =>
            a.id === alertId
              ? {
                  ...a,
                  acknowledgedByUser: true,
                  acknowledgedAtIso: res.data.acknowledgedAtIso,
                }
              : a,
          ),
        );
        return res;
      }

      const nowIso = new Date().toISOString();
      setAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? { ...a, acknowledgedByUser: true, acknowledgedAtIso: nowIso }
            : a,
        ),
      );
      return { ok: true, data: { alertId, acknowledgedAtIso: nowIso } };
    },
    [session],
  );

  const loading =
    manualLoading ||
    (isCitizenAuthenticated && currentUserId !== null && loadedUserId !== currentUserId);

  const value = useMemo<CitizenContextValue>(
    () => ({
      reports: isCitizenAuthenticated ? reports : [],
      alerts: isCitizenAuthenticated ? alerts : [],
      loading,
      error: isCitizenAuthenticated ? error : null,
      isDemoData: Boolean(session?.isDemo),
      refreshData,
      submitSighting,
      confirmAlertReceived,
    }),
    [
      isCitizenAuthenticated,
      reports,
      alerts,
      loading,
      error,
      session?.isDemo,
      refreshData,
      submitSighting,
      confirmAlertReceived,
    ],
  );

  return (
    <CitizenContext.Provider value={value}>{children}</CitizenContext.Provider>
  );
}
