"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useCitizen } from "@/hooks/use-citizen";
import { useOperations } from "@/hooks/use-operations";
import { buildWorkspaceNotifications } from "@/lib/notifications/workspace-notifications";
import { useRealtime } from "@/providers/realtime-provider";
import type { UserRole } from "@/types";

interface NotificationMenuProps {
  workspaceRole?: UserRole;
}

export function NotificationMenu({ workspaceRole }: NotificationMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { incidents, isDemoData: isOfficerDemo } = useOperations();
  const {
    alerts: citizenAlerts,
    reports: citizenReports,
    isDemoData: isCitizenDemo,
  } = useCitizen();
  const realtime = useRealtime();

  const items = useMemo(
    () =>
      buildWorkspaceNotifications({
        workspaceRole,
        incidents,
        citizenAlerts,
        citizenReports,
        aiPlanEvents: realtime.aiPlanEvents,
        routeObstructions: realtime.routeObstructions,
        geofenceTransitions: realtime.geofenceTransitions,
        lastAssignmentSignalAt: realtime.lastAssignmentSignalAt,
      }),
    [
      workspaceRole,
      incidents,
      citizenAlerts,
      citizenReports,
      realtime.aiPlanEvents,
      realtime.routeObstructions,
      realtime.geofenceTransitions,
      realtime.lastAssignmentSignalAt,
    ],
  );

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const isDemo =
    workspaceRole === "CITIZEN"
      ? isCitizenDemo
      : workspaceRole === "OFFICER"
        ? isOfficerDemo
        : false;

  const badgeCount = items.length;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={
          badgeCount > 0
            ? `Notifications (${badgeCount} active items)`
            : "Notifications"
        }
        className="gs-floating relative flex h-9 w-9 items-center justify-center rounded-xl text-text-secondary hover:text-foreground"
      >
        <Bell className="h-4 w-4" />
        {badgeCount > 0 && (
          <span
            className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-warning"
            aria-hidden="true"
          />
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Recent notifications"
          className="gs-floating absolute right-0 mt-2 w-80 max-w-[calc(100vw-24px)] rounded-2xl p-3.5 z-50"
        >
          <div className="flex items-center justify-between border-b border-border-subtle pb-2">
            <span className="text-[13px] font-semibold text-foreground">
              Notifications ({badgeCount})
            </span>
            <span className="text-[11px] text-text-muted">
              {isDemo
                ? "Demo session"
                : realtime.socketState === "connected"
                  ? "Live stream"
                  : "Session queue"}
            </span>
          </div>

          {items.length === 0 ? (
            <p className="mt-2.5 rounded-xl bg-surface-secondary/70 p-3 text-[12px] text-text-secondary">
              No active notifications for this workspace right now.
            </p>
          ) : (
            <ul className="mt-2.5 space-y-2 text-[12px] max-h-72 overflow-y-auto pr-0.5">
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="block rounded-xl bg-surface-secondary/70 border border-border-subtle p-2.5 hover:bg-surface-secondary transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-primary">
                        {item.tag}
                      </span>
                      <span className="font-mono text-[10px] text-text-muted gs-tabular">
                        {item.timeLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 font-medium text-foreground truncate">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-text-secondary truncate">
                      {item.detail}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <p className="mt-2.5 border-t border-border-subtle pt-2 text-[10px] text-text-muted">
            Session feed derived from live alerts, incidents, and Socket.IO
            events. Account-wide read/unread sync awaits backend support.
          </p>
        </div>
      )}
    </div>
  );
}
