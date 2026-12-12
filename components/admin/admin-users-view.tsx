"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Users } from "lucide-react";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { useShell } from "@/hooks/use-shell";
import { API_ENDPOINTS } from "@/lib/api/endpoints";

type AdminUserDto = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  responderProfile?: {
    id: string;
    division?: string | null;
    designation?: string | null;
    status: string;
  } | null;
};

export function AdminUsersView() {
  const { session } = useAuth();
  const { state: shellState } = useShell();
  const isDemo = Boolean(session?.isDemo);
  const [users, setUsers] = useState<AdminUserDto[]>([]);
  const [loading, setLoading] = useState(!isDemo);
  const [error, setError] = useState<string | null>(null);

  const effectiveUsers = useMemo(() => {
    if (isDemo) return [];
    const q = shellState.searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      `${u.name} ${u.email} ${u.role} ${u.responderProfile?.division ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [isDemo, users, shellState.searchQuery]);
  const effectiveLoading = isDemo ? false : loading;
  const effectiveError = isDemo ? null : error;

  const fetchUsersDirectory = useCallback(async () => {
    const res = await fetch(API_ENDPOINTS.admin.users, {
      credentials: "include",
      cache: "no-store",
    });
    const data = (await res.json().catch(() => null)) as {
      users?: AdminUserDto[];
      message?: string;
    } | null;
    if (!res.ok) {
      return {
        users: [] as AdminUserDto[],
        error: data?.message ?? "Failed to load Supabase users.",
      };
    }
    return { users: data?.users ?? [], error: null as string | null };
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchUsersDirectory();
      setUsers(result.users);
      setError(result.error);
    } finally {
      setLoading(false);
    }
  }, [fetchUsersDirectory]);

  useEffect(() => {
    if (isDemo) return;
    let active = true;
    void fetchUsersDirectory().then((result) => {
      if (!active) return;
      setUsers(result.users);
      setError(result.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [isDemo, fetchUsersDirectory]);

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Super Admin · RBAC Directory
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            User Management
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Live account roster provisioned in Supabase PostgreSQL across
            Citizen, Forest Officer, Field Responder, and Admin roles.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadUsers()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-foreground hover:bg-surface-secondary"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh Directory
        </button>
      </header>

      {isDemo && (
        <SampleDataNotice label="Demo Mode · Live PostgreSQL user provisioning directory (/api/v1/admin/users) requires an authenticated backend Admin session." />
      )}

      {effectiveError ? (
        <SurfaceCard elevation="soft" padding="md">
          <p className="text-[13px] text-danger">{effectiveError}</p>
        </SurfaceCard>
      ) : null}

      <SurfaceCard elevation="raised" padding="md" className="space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-foreground">
            Registered Platform Users ({effectiveUsers.length})
          </h2>
        </div>

        {effectiveLoading ? (
          <p className="text-[13px] text-text-secondary">Loading user roster...</p>
        ) : effectiveUsers.length === 0 ? (
          <p className="text-[13px] text-text-secondary">
            {isDemo
              ? "No live database users loaded while in Demo Mode."
              : "No users found."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border text-[12px] text-text-secondary">
                  <th className="py-2 pr-4 font-medium">Name</th>
                  <th className="py-2 pr-4 font-medium">Email</th>
                  <th className="py-2 pr-4 font-medium">Role</th>
                  <th className="py-2 pr-4 font-medium">Division / Unit</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {effectiveUsers.map((user) => (
                  <tr key={user.id} className="border-b border-border/60">
                    <td className="py-2.5 pr-4 font-medium text-foreground">
                      {user.name}
                    </td>
                    <td className="py-2.5 pr-4 text-text-secondary">
                      {user.email}
                    </td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge
                        tone={
                          user.role === "ADMIN"
                            ? "critical"
                            : user.role === "OFFICER"
                              ? "info"
                              : user.role === "RESPONDER"
                                ? "success"
                                : "neutral"
                        }
                      >
                        {user.role}
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 pr-4 text-text-secondary">
                      {user.responderProfile
                        ? `${user.responderProfile.division ?? "Odisha Forest Division"} (${user.responderProfile.status})`
                        : "—"}
                    </td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge tone={user.isActive ? "success" : "warning"}>
                        {user.isActive ? "Active" : "Suspended"}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
