import type { Metadata } from "next";
import { OfficerRespondersView } from "@/components/officer/officer-responders-view";

export const metadata: Metadata = {
  title: "Patrol Responders",
};

export default function OfficerRespondersPage() {
  return <OfficerRespondersView />;
}
