"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { getNavigationForRole } from "@/config/navigation";
import { getDashboardPathForRole, getRoleDefinition } from "@/config/roles";
import { SITE_CONFIG } from "@/config/site";
import type { BreadcrumbItem, UserRole } from "@/types";
import { DashboardShell } from "./dashboard-shell";

interface RoleCommandShellProps {
  role: Extract<UserRole, "OFFICER" | "ADMIN">;
  children: ReactNode;
}

export function RoleCommandShell({ role, children }: RoleCommandShellProps) {
  const pathname = usePathname();
  const navigation = getNavigationForRole(role);
  const roleDef = getRoleDefinition(role);

  const allItems = navigation.sections.flatMap((section) => section.items);
  const currentItem = allItems.find((item) => item.href === pathname);

  const breadcrumbs: BreadcrumbItem[] = [
    { label: SITE_CONFIG.name, href: getDashboardPathForRole(role) },
    { label: roleDef.workspaceLabel },
    ...(currentItem ? [{ label: currentItem.label }] : []),
  ];

  return (
    <DashboardShell role={role} breadcrumbs={breadcrumbs}>
      {children}
    </DashboardShell>
  );
}
