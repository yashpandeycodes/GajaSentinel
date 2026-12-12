import type { Metadata } from "next";
import { PlaceholderWorkspaceView } from "@/components/shared/placeholder-workspace-view";

export const metadata: Metadata = {
  title: "Live Map",
};

export default function OfficerMapPage() {
  return (
    <PlaceholderWorkspaceView
      roleLabel="Forest Officer · Operations"
      title="Live Geospatial Map"
      description="Full-screen cartographic operations view for herd corridors, incidents, and responder locations."
      routePath="/officer/map"
      backHref="/officer/dashboard"
      backLabel="Back to Operations Overview"
      plannedCapabilities={[
        "Interactive vector basemap with forest division boundaries",
        "Live incident markers and exposure buffer zones",
        "Authorised field responder GPS track overlays",
      ]}
    />
  );
}
