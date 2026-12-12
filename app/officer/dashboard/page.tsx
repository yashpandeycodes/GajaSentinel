import type { Metadata } from "next";
import { OfficerDashboardView } from "@/components/dashboard/officer-dashboard-view";

export const metadata: Metadata = {
  title: "Officer Operations Overview",
};

export default function OfficerDashboardPage() {
  return <OfficerDashboardView />;
}
