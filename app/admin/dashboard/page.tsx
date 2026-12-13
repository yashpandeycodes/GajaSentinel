import type { Metadata } from "next";
import { AdminDashboardView } from "@/components/dashboard/admin-dashboard-view";

export const metadata: Metadata = {
  title: "Administration Overview",
};

export const instant = false;

export default function AdminDashboardPage() {
  return <AdminDashboardView />;
}
