import type { Metadata } from "next";
import { SafetyAlertsView } from "@/components/citizen/safety-alerts-view";

export const metadata: Metadata = {
  title: "Safety Alerts",
};

export const instant = false;

export default function CitizenAlertsPage() {
  return <SafetyAlertsView />;
}
