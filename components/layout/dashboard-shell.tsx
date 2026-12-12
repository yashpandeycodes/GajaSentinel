"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { RoleRouteGuard } from "@/components/auth/role-route-guard";
import { getNavigationForRole } from "@/config/navigation";
import { getDashboardPathForRole, getRoleDefinition } from "@/config/roles";
import { useAuth } from "@/hooks/use-auth";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useShell } from "@/hooks/use-shell";
import type { BreadcrumbItem, RoleNavigationConfig, UserRole } from "@/types";
import { Sidebar, type SidebarUserSummary } from "./sidebar";
import { TopBar } from "./top-bar";

interface DashboardShellProps {
  children: ReactNode;
  breadcrumbs: readonly BreadcrumbItem[];
  role?: UserRole;
  navigationOverride?: RoleNavigationConfig;
}

export function DashboardShell({
  children,
  breadcrumbs,
  role,
  navigationOverride,
}: DashboardShellProps) {
  const pathname = usePathname();
  const { session, status } = useAuth();
  const {
    state,
    toggleSidebar,
    setSidebarCollapsed,
    setMobileNavOpen,
    setSearchQuery,
  } = useShell();

  // Tablet breakpoint: automatically keep sidebar compact between md (768px) and lg (1024px)
  const isTabletViewport = useMediaQuery(
    "(min-width: 768px) and (max-width: 1023px)",
  );

  useEffect(() => {
    setSidebarCollapsed(isTabletViewport);
  }, [isTabletViewport, setSidebarCollapsed]);

  // Close mobile drawer on Escape key
  useEffect(() => {
    if (!state.mobileNavOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [state.mobileNavOpen, setMobileNavOpen]);

  const effectiveRole = role ?? state.activeRole;
  const navigation =
    navigationOverride ?? getNavigationForRole(effectiveRole);
  const roleDef = getRoleDefinition(navigation.role);

  const userSummary: SidebarUserSummary = session
    ? {
        displayName: session.user.fullName,
        subtitle: session.user.areaLabel ?? roleDef.label,
        initials: session.user.initials,
        isDemo: session.isDemo,
      }
    : {
        displayName: status === "loading" ? "Checking session" : "Not signed in",
        subtitle: `${roleDef.label} workspace`,
        initials: roleDef.shortLabel.slice(0, 2).toUpperCase(),
      };

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar
        navigation={navigation}
        userSummary={userSummary}
        homeHref={getDashboardPathForRole(navigation.role)}
        collapsed={state.sidebarCollapsed}
        mobileOpen={state.mobileNavOpen}
        onToggleCollapse={toggleSidebar}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <TopBar
          breadcrumbs={breadcrumbs}
          searchQuery={state.searchQuery}
          onSearchChange={setSearchQuery}
          connectionStatus={state.connectionStatus}
          workspaceRole={navigation.role}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        <main className="flex-1 min-w-0 p-4 sm:p-6">
          <div className="mx-auto max-w-[1480px]">
            <RoleRouteGuard workspaceRole={navigation.role}>
              <div key={pathname} className="gs-animate-fade-up">
                {children}
              </div>
            </RoleRouteGuard>
          </div>
        </main>
      </div>
    </div>
  );
}
