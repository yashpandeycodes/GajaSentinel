import type { Metadata } from "next";
import { OfficerCommanderView } from "@/components/officer/officer-commander-view";

export const metadata: Metadata = {
  title: "Intelligence & AI Commander",
};

export default function OfficerIntelligencePage() {
  return <OfficerCommanderView />;
}
