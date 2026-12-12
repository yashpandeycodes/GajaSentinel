"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";

export function NotificationMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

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
        <span
          className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-warning"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="region"
          aria-label="Recent notifications"
          className="gs-floating absolute right-0 mt-2 w-72 rounded-2xl p-3.5 z-50"
        >
          <div className="flex items-center justify-between border-b border-border-subtle pb-2">
            <span className="text-[13px] font-semibold text-foreground">
              Notifications
            </span>
            <span className="text-[11px] text-text-muted">Preview feed</span>
          </div>
          <ul className="mt-2.5 space-y-2 text-[12px]">
            <li className="rounded-xl bg-surface-secondary/70 border border-border-subtle p-2.5">
              <p className="font-medium text-foreground">
                INC-2041 · East Basin sighting
              </p>
              <p className="mt-0.5 text-[11px] text-text-secondary">
                Citizen report logged and awaiting field verification.
              </p>
            </li>
            <li className="rounded-xl bg-surface-secondary/70 border border-border-subtle p-2.5">
              <p className="font-medium text-foreground">
                INC-2040 · Officer review pending
              </p>
              <p className="mt-0.5 text-[11px] text-text-secondary">
                Corridor overlap noted near North Railway Buffer.
              </p>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
