import type { Metadata } from "next";
import { PlaceholderWorkspaceView } from "@/components/shared/placeholder-workspace-view";

export const metadata: Metadata = {
  title: "Current Assignment",
};

export default function ResponderAssignmentsPage() {
  return (
    <PlaceholderWorkspaceView
      roleLabel="Field Responder · Dispatch"
      title="Current Assignment"
      description="View active dispatch coordinates, incident brief, and authorised GPS location sharing controls."
      routePath="/responder/assignments"
      backHref="/responder/dashboard"
      backLabel="Back to Responder Overview"
      plannedCapabilities={[
        "Active incident coordinates and sector approach guidance",
        "Shift status and assignment acknowledgement actions",
        "Authorised field GPS sharing toggle with explicit consent",
      ]}
    />
  );
}
