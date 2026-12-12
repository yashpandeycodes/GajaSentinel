import type { Metadata } from "next";
import { PlaceholderWorkspaceView } from "@/components/shared/placeholder-workspace-view";

export const metadata: Metadata = {
  title: "Village Alerts",
};

export default function OfficerAlertsPage() {
  return (
    <PlaceholderWorkspaceView
      roleLabel="Forest Officer · Community"
      title="Village Alerts"
      description="Draft, approve, and issue targeted safety alerts to nearby settlements."
      routePath="/officer/alerts"
      backHref="/officer/dashboard"
      backLabel="Back to Operations Overview"
      plannedCapabilities={[
        "Geofenced safety advisory drafting for buffer settlements",
        "Bilingual English and Odia alert templates",
        "Officer approval audit log and delivery status",
      ]}
    />
  );
}
