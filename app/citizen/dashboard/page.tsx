import type { Metadata } from "next";
import { CitizenDashboard } from "@/components/citizen/citizen-dashboard";

export const metadata: Metadata = {
  title: "Citizen Overview",
};

export const instant = false;

export default function CitizenDashboardPage() {
  return <CitizenDashboard />;
}
