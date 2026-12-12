"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useOperations } from "@/hooks/use-operations";
import { formatShortTimestamp } from "@/lib/operations/lifecycle";
import type { UserRole } from "@/types";

interface NotificationMenuProps {
  workspaceRole?: UserRole;
}

export function NotificationMenu({ workspaceRole }: NotificationMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { incidents, isDemoData } = useOperations();

  const officerNotifications = useMemo(() => {
    if (workspaceRole !== "OFFICER") return [];
    return incidents
      .filter(
        (inc) =>
          inc.operationalStatus !== "RESOLVED" &&
          (inc.verificationStatus === "PENDING_REVIEW" ||
            inc.verificationStatus === "UNDER_REVIEW" ||
            !inc.assignedResponderId),
      )
      .slice(0, 4);
  }, [incidents, workspaceRole]);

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

  const showDot =
    workspaceRole === "OFFICER" ? officerNotifications.length > 0 : false;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Notifications"
        className="gs-floating relative flex h-9 w-9 items-center justify-center rounded-xl text-text-secondary hover:text-foreground"
      >
        <Bell className="h-4 w-4" />
        {showDot && (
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
          className="gs-floating absolute right-0 mt-2 w-76 rounded-2xl p-3.5 z-50"
        >
          <div className="flex items-center justify-between border-b border-border-subtle pb-2">
            <span className="text-[13px] font-semibold text-foreground">
              Notifications
            </span>
            <span className="text-[11px] text-text-muted">
              {isDemoData ? "Demo queue" : "Queue feed"}
            </span>
          </div>

          {workspaceRole === "OFFICER" ? (
            officerNotifications.length === 0 ? (
              <p className="mt-2.5 rounded-xl bg-surface-secondary/70 p-3 text-[12px] text-text-secondary">
                No unverified or unassigned active incidents right now.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2 text-[12px]">
                {officerNotifications.map((inc) => (
                  <li key={inc.id}>
                    <Link
                      href={`/officer/incidents/${inc.id}`}
                      onClick={() => setOpen(false)}
                      className="block rounded-xl bg-surface-secondary/70 border border-border-subtle p-2.5 hover:bg-surface-secondary transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-mono font-medium text-primary">
                          {inc.code}
                        </p>
                        <span className="font-mono text-[10px] text-text-muted gs-tabular">
                          {formatShortTimestamp(inc.reportedAtIso)}
                        </span>
                      </div>
                      <p className="mt-0.5 font-medium text-foreground truncate">
                        {inc.generalLocation}
                      </p>
                      <p className="mt-0.5 text-[11px] text-text-secondary">
                        {inc.verificationStatus.replaceAll("_", " ")} ·{" "}
                        {inc.operationalStatus.replaceAll("_", " ")}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <p className="mt-2.5 rounded-xl bg-surface-secondary/70 p-3 text-[12px] text-text-secondary">
              Notifications for this workspace will connect in a later milestone.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
