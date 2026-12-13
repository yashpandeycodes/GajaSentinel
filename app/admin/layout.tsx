import type { ReactNode } from "react";
import { RoleCommandShell } from "@/components/layout/role-command-shell";

export const instant = false;

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <RoleCommandShell role="ADMIN">{children}</RoleCommandShell>;
}
