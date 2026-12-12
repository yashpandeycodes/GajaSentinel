import type { Metadata } from "next";
import { PlaceholderWorkspaceView } from "@/components/shared/placeholder-workspace-view";

export const metadata: Metadata = {
  title: "AI Commander",
};

export default function OfficerIntelligencePage() {
  return (
    <PlaceholderWorkspaceView
      roleLabel="Forest Officer · Intelligence"
      title="AI Commander"
      description="Review corridor risk forecasts, response recommendations, and officer-approved advisories."
      routePath="/officer/intelligence"
      backHref="/officer/dashboard"
      backLabel="Back to Operations Overview"
      plannedCapabilities={[
        "Corridor crossing probability windows across forest sectors",
        "Structured response recommendations awaiting officer approval",
        "Evidence triage summaries linked to active incidents",
      ]}
    />
  );
}
