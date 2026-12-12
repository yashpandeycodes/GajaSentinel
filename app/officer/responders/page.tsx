import type { Metadata } from "next";
import { PlaceholderWorkspaceView } from "@/components/shared/placeholder-workspace-view";

export const metadata: Metadata = {
  title: "Field Responders",
};

export default function OfficerRespondersPage() {
  return (
    <PlaceholderWorkspaceView
      roleLabel="Forest Officer · Operations"
      title="Field Responders"
      description="Monitor patrol team availability, sector assignments, and authorised GPS check-ins."
      routePath="/officer/responders"
      backHref="/officer/dashboard"
      backLabel="Back to Operations Overview"
      plannedCapabilities={[
        "Live shift readiness roster across forest sectors",
        "Active dispatch assignment status per response unit",
        "Authorised GPS check-in timestamps and communication logs",
      ]}
    />
  );
}
