import type { ReactNode } from "react";
import { FieldShell } from "@/components/layout/field-shell";

export const instant = false;

export default function ResponderLayout({ children }: { children: ReactNode }) {
  return <FieldShell role="RESPONDER">{children}</FieldShell>;
}
