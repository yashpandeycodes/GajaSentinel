import type { Metadata } from "next";
import { PlaceholderWorkspaceView } from "@/components/shared/placeholder-workspace-view";

export const metadata: Metadata = {
  title: "Incident Management",
};

export default function OfficerIncidentsPage() {
  return (
    <PlaceholderWorkspaceView
      roleLabel="Forest Officer · Operations"
      title="Incident Management"
      description="Verify citizen sightings, review attached evidence, and dispatch field responder units."
      routePath="/officer/incidents"
      backHref="/officer/dashboard"
      backLabel="Back to Operations Overview"
      plannedCapabilities={[
        "Triage queue for unverified citizen and patrol submissions",
        "Evidence analysis review and severity classification",
        "Responder assignment and containment closure workflow",
      ]}
    />
  );
}
