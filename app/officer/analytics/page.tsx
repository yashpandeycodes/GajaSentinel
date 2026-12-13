import type { Metadata } from "next";
import { HistoricalAnalyticsView } from "@/components/analytics/historical-analytics-view";

export const metadata: Metadata = {
  title: "Conflict Analytics",
};

export const instant = false;

export default function OfficerAnalyticsPage() {
  return <HistoricalAnalyticsView scopeLabel="Officer Analytics" />;
}
