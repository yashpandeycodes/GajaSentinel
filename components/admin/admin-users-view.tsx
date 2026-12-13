"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { SampleDataNotice } from "@/components/shared/sample-data-notice";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import { useAuth } from "@/hooks/use-auth";
import { useShell } from "@/hooks/use-shell";
import { API_ENDPOINTS } from "@/lib/api/endpoints";

type PlatformRole = "CITIZEN" | "OFFICER" | "RESPONDER" | "ADMIN";

type AdminUserDto = {
  id: string;
  name: string;
  email: string;
  role: PlatformRole;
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
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<PlatformRole>("RESPONDER");
  const [newDivision, setNewDivision] = useState("Odisha Forest Division");
  const [newDesignation, setNewDesignation] = useState("Rapid Response Ranger");
  const [creating, setCreating] = useState(false);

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

  const handleProvisionUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isDemo) return;
    setCreating(true);
    setError(null);
    setStatusNote(null);

    try {
      const res = await fetch(API_ENDPOINTS.admin.users, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          password: newPassword,
          role: newRole,
          ...(newRole === "RESPONDER"
            ? { division: newDivision, designation: newDesignation }
            : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
        user?: AdminUserDto;
      } | null;

      if (!res.ok || !data?.user) {
        setError(data?.message ?? "Failed to provision account.");
        return;
      }

      setUsers((prev) => [data.user!, ...prev]);
      setStatusNote(`Provisioned ${data.user.name} (${data.user.role}).`);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setShowCreateForm(false);
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (
    userId: string,
    patch: { role?: PlatformRole; isActive?: boolean; division?: string },
  ) => {
    if (isDemo) return;
    setBusyUserId(userId);
    setError(null);
    setStatusNote(null);
    try {
      const res = await fetch(API_ENDPOINTS.admin.users, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId, ...patch }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
        user?: AdminUserDto;
      } | null;

      if (!res.ok || !data?.user) {
        setError(data?.message ?? "Permission update failed.");
        return;
      }

      setUsers((prev) => prev.map((u) => (u.id === userId ? data.user! : u)));
      setStatusNote(`Updated ${data.user.name} (${data.user.role}).`);
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-primary">
            Super Admin · RBAC Directory &amp; Provisioning
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[30px] font-semibold tracking-[-0.02em] text-foreground leading-tight">
            User Management
          </h1>
          <p className="mt-1.5 text-[14px] text-text-secondary max-w-2xl">
            Provision accounts, assign RBAC roles (Citizen, Forest Officer,
            Field Responder, Super Admin), set responder divisions, and activate
            or suspend access.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isDemo && (
            <button
              type="button"
              onClick={() => setShowCreateForm((prev) => !prev)}
              className="gs-btn-primary inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {showCreateForm ? "Close Form" : "Provision User"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-medium text-foreground hover:bg-surface-secondary"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>
      </header>

      {isDemo && (
        <SampleDataNotice label="Demo Mode · Live PostgreSQL user provisioning & permission updates (/api/v1/admin/users) require an authenticated backend Admin session." />
      )}

      {statusNote ? (
        <SurfaceCard elevation="soft" padding="sm">
          <p className="inline-flex items-center gap-2 text-[13px] text-primary">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusNote}</span>
          </p>
        </SurfaceCard>
      ) : null}

      {effectiveError ? (
        <SurfaceCard elevation="soft" padding="md">
          <p className="text-[13px] text-danger">{effectiveError}</p>
        </SurfaceCard>
      ) : null}

      {showCreateForm && !isDemo ? (
        <SurfaceCard elevation="raised" padding="md">
          <form onSubmit={handleProvisionUser} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-foreground">
                Provision New Account
              </h2>
              <span className="text-[12px] text-text-muted">
                Argon2 hashed password · persisted to Supabase
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-[12px] text-text-secondary">
                Full Name
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Ranger A. Mohanty"
                  className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
                />
              </label>

              <label className="text-[12px] text-text-secondary">
                Email Address
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="ranger@gajasentinel.in"
                  className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
                />
              </label>

              <label className="text-[12px] text-text-secondary">
                Initial Password (min 8 chars)
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
                />
              </label>

              <label className="text-[12px] text-text-secondary">
                RBAC Role
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as PlatformRole)}
                  className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-2.5 text-[13px] text-foreground"
                >
                  <option value="CITIZEN">CITIZEN (Public User)</option>
                  <option value="OFFICER">OFFICER (Forest Authority)</option>
                  <option value="RESPONDER">RESPONDER (Field Patrol)</option>
                  <option value="ADMIN">ADMIN (Super Admin)</option>
                </select>
              </label>

              {newRole === "RESPONDER" && (
                <>
                  <label className="text-[12px] text-text-secondary">
                    Forest Division
                    <input
                      type="text"
                      value={newDivision}
                      onChange={(e) => setNewDivision(e.target.value)}
                      className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
                    />
                  </label>
                  <label className="text-[12px] text-text-secondary">
                    Designation
                    <input
                      type="text"
                      value={newDesignation}
                      onChange={(e) => setNewDesignation(e.target.value)}
                      className="gs-surface-recessed mt-1 h-9 w-full rounded-xl px-3 text-[13px] text-foreground"
                    />
                  </label>
                </>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="gs-btn-primary inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium disabled:opacity-60"
              >
                {creating ? "Provisioning..." : "Create Account"}
              </button>
            </div>
          </form>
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
                  <th className="py-2 pr-4 font-medium">RBAC Role</th>
                  <th className="py-2 pr-4 font-medium">Division / Unit</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-2 font-medium text-right">Access Control</th>
                </tr>
              </thead>
              <tbody>
                {effectiveUsers.map((user) => {
                  const isSelf = session?.user.id === user.id;
                  const busy = busyUserId === user.id;
                  return (
                    <tr key={user.id} className="border-b border-border/60">
                      <td className="py-2.5 pr-4 font-medium text-foreground">
                        {user.name}
                        {isSelf && (
                          <span className="ml-1.5 text-[11px] text-primary">(You)</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-text-secondary">
                        {user.email}
                      </td>
                      <td className="py-2.5 pr-4">
                        <select
                          aria-label={`Role for ${user.name}`}
                          disabled={busy || isSelf}
                          value={user.role}
                          onChange={(e) =>
                            void handleUpdateUser(user.id, {
                              role: e.target.value as PlatformRole,
                            })
                          }
                          className="gs-surface-recessed h-8 rounded-lg px-2 text-[12px] font-medium text-foreground disabled:opacity-60"
                        >
                          <option value="CITIZEN">CITIZEN</option>
                          <option value="OFFICER">OFFICER</option>
                          <option value="RESPONDER">RESPONDER</option>
                          <option value="ADMIN">ADMIN</option>
                        </select>
                      </td>
                      <td className="py-2.5 pr-4 text-text-secondary">
                        {user.role === "RESPONDER" || user.responderProfile ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              aria-label={`Division for ${user.name}`}
                              defaultValue={
                                user.responderProfile?.division ?? "Odisha Forest Division"
                              }
                              disabled={busy || isDemo}
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                const prev =
                                  user.responderProfile?.division ??
                                  "Odisha Forest Division";
                                if (val.length >= 2 && val !== prev) {
                                  void handleUpdateUser(user.id, { division: val });
                                }
                              }}
                              className="gs-surface-recessed h-8 w-44 rounded-lg px-2 text-[12px] text-foreground"
                            />
                            {user.responderProfile?.status ? (
                              <span className="text-[11px] text-text-muted">
                                ({user.responderProfile.status})
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusBadge tone={user.isActive ? "success" : "warning"}>
                          {user.isActive ? "Active" : "Suspended"}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 pr-2 text-right">
                        <button
                          type="button"
                          disabled={busy || isSelf}
                          onClick={() =>
                            void handleUpdateUser(user.id, {
                              isActive: !user.isActive,
                            })
                          }
                          className="gs-btn-secondary inline-flex h-8 items-center rounded-lg px-2.5 text-[12px] font-medium disabled:opacity-50"
                        >
                          {user.isActive ? "Suspend" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
}
