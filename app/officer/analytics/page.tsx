import type { Metadata } from "next";
import { HistoricalAnalyticsView } from "@/components/analytics/historical-analytics-view";

export const metadata: Metadata = {
  title: "Conflict Analytics",
};

export default function OfficerAnalyticsPage() {
  return <HistoricalAnalyticsView scopeLabel="Officer Analytics" />;
}
