import type { Metadata } from "next";
import { OfficerAlertsView } from "@/components/officer/officer-alerts-view";

export const metadata: Metadata = {
  title: "Village Alerts",
};

export const instant = false;

export default function OfficerAlertsPage() {
  return <OfficerAlertsView />;
}
