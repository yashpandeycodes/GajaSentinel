import type { Metadata } from "next";
import { PlaceholderWorkspaceView } from "@/components/shared/placeholder-workspace-view";

export const metadata: Metadata = {
  title: "Assignment History",
};

export default function ResponderHistoryPage() {
  return (
    <PlaceholderWorkspaceView
      roleLabel="Field Responder · Dispatch"
      title="Assignment History"
      description="Review completed field responses, patrol logs, and containment notes."
      routePath="/responder/history"
      backHref="/responder/dashboard"
      backLabel="Back to Responder Overview"
      plannedCapabilities={[
        "Log of completed patrol dispatches and resolution timestamps",
        "Field observation notes submitted during containment",
        "Sector coverage summary per shift",
      ]}
    />
  );
}
