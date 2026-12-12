import type { ReactNode } from "react";
import { FieldShell } from "@/components/layout/field-shell";

export const instant = false;

export default function CitizenLayout({ children }: { children: ReactNode }) {
  return <FieldShell role="CITIZEN">{children}</FieldShell>;
}
