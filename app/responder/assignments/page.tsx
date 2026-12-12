import type { Metadata } from "next";
import { ResponderWorkspace } from "@/components/responder/responder-workspace";

export const metadata: Metadata = {
  title: "Active Assignments",
};

export const instant = false;

export default function ResponderAssignmentsPage() {
  return <ResponderWorkspace section="assignments" />;
}
