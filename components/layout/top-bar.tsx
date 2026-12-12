"use client";

import { usePathname, useRouter } from "next/navigation";
import { Menu, Search } from "lucide-react";
import type { BreadcrumbItem, ConnectionStatus, UserRole } from "@/types";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { AccountMenu } from "./account-menu";
import { Breadcrumbs } from "./breadcrumbs";
import { NotificationMenu } from "./notification-menu";

interface TopBarProps {
  breadcrumbs: readonly BreadcrumbItem[];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  connectionStatus: ConnectionStatus;
  workspaceRole: UserRole;
  onOpenMobileNav: () => void;
}

const CONNECTION_META: Record<
  ConnectionStatus,
  { label: string; dotClass: string; textClass: string }
> = {
  standby: {
    label: "Telemetry Standby",
    dotClass: "bg-sage",
    textClass: "text-text-secondary",
  },
  connected: {
    label: "Stream Active",
    dotClass: "bg-success",
    textClass: "text-success",
  },
  degraded: {
    label: "Relay Degraded",
    dotClass: "bg-warning",
    textClass: "text-warning",
  },
  offline: {
    label: "Offline Mode",
    dotClass: "bg-danger",
    textClass: "text-danger",
  },
};

export function TopBar({
  breadcrumbs,
  searchQuery,
  onSearchChange,
  connectionStatus,
  workspaceRole,
  onOpenMobileNav,
}: TopBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const connection = CONNECTION_META[connectionStatus];

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (
      workspaceRole === "OFFICER" &&
      pathname !== "/officer/incidents" &&
      pathname !== "/officer/map"
    ) {
      router.push("/officer/incidents");
      return;
    }
    if (
      workspaceRole === "ADMIN" &&
      pathname !== "/admin/areas" &&
      pathname !== "/admin/users"
    ) {
      router.push("/admin/areas");
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 border-b border-border bg-sidebar/90 backdrop-blur-sm">
      <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6">
        {/* Left: Mobile drawer button + Breadcrumbs */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="gs-floating rounded-lg p-2 text-text-secondary hover:text-foreground md:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <Breadcrumbs items={breadcrumbs} />
        </div>

        {/* Right: Recessed Search + Connection Status + Notifications + Account */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <form
            onSubmit={handleSearchSubmit}
            className="relative hidden sm:block w-52 lg:w-64"
          >
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search sectors, IDs..."
              aria-label="Search incidents or sectors"
              className="gs-surface-recessed h-9 w-full rounded-xl pl-8.5 pr-3 text-[13px] text-foreground placeholder:text-text-muted transition-colors focus:border-primary/45"
            />
          </form>

          <div
            className="hidden lg:inline-flex items-center gap-2 rounded-lg bg-surface-secondary/75 px-2.5 py-1.5 text-[12px] font-medium"
            title={`Realtime transport: ${connection.label}`}
          >
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${connection.dotClass} ${
                connectionStatus === "connected" ? "gs-pulse-dot text-success" : ""
              }`}
              aria-hidden="true"
            />
            <span className={connection.textClass}>{connection.label}</span>
          </div>

          <ThemeToggle className="!h-9 !w-9" />
          <NotificationMenu workspaceRole={workspaceRole} />
          <AccountMenu workspaceRole={workspaceRole} />
        </div>
      </div>
    </header>
  );
}
