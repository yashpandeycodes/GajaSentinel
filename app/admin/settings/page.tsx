import type { Metadata } from "next";
import { AdminSettingsView } from "@/components/admin/admin-settings-view";

export const metadata: Metadata = {
  title: "System Settings & Health",
};

export const instant = false;

export default function AdminSettingsPage() {
  return <AdminSettingsView />;
}
