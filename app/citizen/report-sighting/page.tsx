import type { Metadata } from "next";
import { SightingReportForm } from "@/components/citizen/sighting-report-form";

export const metadata: Metadata = {
  title: "Report Elephant Sighting",
};

export default function CitizenReportSightingPage() {
  return <SightingReportForm />;
}
