import type { Metadata } from "next";
import { ReportHistory } from "@/components/citizen/report-history";

export const metadata: Metadata = {
  title: "My Reports",
};

export const instant = false;

export default function CitizenMyReportsPage() {
  return <ReportHistory />;
}
