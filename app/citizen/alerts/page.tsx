import type { Metadata } from "next";
import { SafetyAlertsView } from "@/components/citizen/safety-alerts-view";

export const metadata: Metadata = {
  title: "Safety Alerts",
};

export default function CitizenAlertsPage() {
  return <SafetyAlertsView />;
}
