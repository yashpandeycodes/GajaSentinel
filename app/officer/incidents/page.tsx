import type { Metadata } from "next";
import { IncidentManagementView } from "@/components/officer/incident-management-view";

export const metadata: Metadata = {
  title: "Incident Management",
};

export const instant = false;

export default function OfficerIncidentsPage() {
  return <IncidentManagementView />;
}
