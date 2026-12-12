import type { Metadata } from "next";
import { PlaceholderWorkspaceView } from "@/components/shared/placeholder-workspace-view";

export const metadata: Metadata = {
  title: "User Management",
};

export default function AdminUsersPage() {
  return (
    <PlaceholderWorkspaceView
      roleLabel="Super Admin · Governance"
      title="User Management"
      description="Approve and provision Forest Officer, Field Responder, and Administrator accounts."
      routePath="/admin/users"
      backHref="/admin/dashboard"
      backLabel="Back to Administration Overview"
      plannedCapabilities={[
        "Authorised onboarding for privileged Officer, Responder, and Admin roles",
        "Division and sector assignment management",
        "Account status controls (active, suspended, revoked)",
      ]}
    />
  );
}
