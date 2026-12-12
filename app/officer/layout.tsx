import type { ReactNode } from "react";
import { RoleCommandShell } from "@/components/layout/role-command-shell";

export const instant = false;

export default function OfficerLayout({ children }: { children: ReactNode }) {
  return <RoleCommandShell role="OFFICER">{children}</RoleCommandShell>;
}
