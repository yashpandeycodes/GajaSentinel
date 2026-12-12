"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { getNavigationForRole } from "@/config/navigation";
import { getDashboardPathForRole, getRoleDefinition } from "@/config/roles";
import { SITE_CONFIG } from "@/config/site";
import type { BreadcrumbItem, UserRole } from "@/types";
import { DashboardShell } from "./dashboard-shell";

interface RoleCommandShellProps {
  role: Extract<UserRole, "OFFICER" | "ADMIN">;
  children: ReactNode;
}

function RoleCommandShellInner({ role, children }: RoleCommandShellProps) {
  const pathname = usePathname();
  const navigation = getNavigationForRole(role);
  const roleDef = getRoleDefinition(role);

  const allItems = [
    ...navigation.sections.flatMap((section) => section.items),
    ...(navigation.settingsItem.availability === "available"
      ? [navigation.settingsItem]
      : []),
  ];
  const exactItem = allItems.find((item) => item.href === pathname);
  const parentItem = !exactItem
    ? allItems.find(
        (item) =>
          item.href !== getDashboardPathForRole(role) &&
          pathname.startsWith(`${item.href}/`),
      )
    : undefined;

  const detailSegment = parentItem
    ? pathname.slice(parentItem.href.length + 1).split("/")[0]
    : undefined;

  const breadcrumbs: BreadcrumbItem[] = [
    { label: SITE_CONFIG.name, href: getDashboardPathForRole(role) },
    { label: roleDef.workspaceLabel },
    ...(exactItem ? [{ label: exactItem.label }] : []),
    ...(parentItem
      ? [
          { label: parentItem.label, href: parentItem.href },
          ...(detailSegment
            ? [{ label: decodeURIComponent(detailSegment).toUpperCase() }]
            : []),
        ]
      : []),
  ];

  return (
    <DashboardShell role={role} breadcrumbs={breadcrumbs}>
      {children}
    </DashboardShell>
  );
}

export function RoleCommandShell({ role, children }: RoleCommandShellProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background p-6 text-[13px] text-text-secondary">
          Loading command workspace...
        </div>
      }
    >
      <RoleCommandShellInner role={role}>{children}</RoleCommandShellInner>
    </Suspense>
  );
}
