import type { Metadata } from "next";
import { ResponderDashboardView } from "@/components/dashboard/responder-dashboard-view";

export const metadata: Metadata = {
  title: "Responder Overview",
};

export default function ResponderDashboardPage() {
  return <ResponderDashboardView />;
}
