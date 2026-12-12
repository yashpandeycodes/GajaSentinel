import type { Metadata } from "next";
import { PlaceholderWorkspaceView } from "@/components/shared/placeholder-workspace-view";

export const metadata: Metadata = {
  title: "System Settings",
};

export default function AdminSettingsPage() {
  return (
    <PlaceholderWorkspaceView
      roleLabel="Super Admin · Governance"
      title="System Settings"
      description="Configure operational defaults, notification policies, and division parameters."
      routePath="/admin/settings"
      backHref="/admin/dashboard"
      backLabel="Back to Administration Overview"
      plannedCapabilities={[
        "Division-wide proximity buffer thresholds and alert rules",
        "Session timeout and role access policy configuration",
        "Localisation defaults (English / Odia)",
      ]}
    />
  );
}
