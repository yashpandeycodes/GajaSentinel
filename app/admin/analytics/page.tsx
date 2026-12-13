import type { Metadata } from "next";
import { HistoricalAnalyticsView } from "@/components/analytics/historical-analytics-view";

export const metadata: Metadata = {
  title: "Platform Analytics",
};

export const instant = false;

export default function AdminAnalyticsPage() {
  return <HistoricalAnalyticsView scopeLabel="Admin Command Analytics" />;
}
