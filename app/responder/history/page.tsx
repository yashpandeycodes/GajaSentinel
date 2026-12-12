import type { Metadata } from "next";
import { ResponderWorkspace } from "@/components/responder/responder-workspace";

export const metadata: Metadata = {
  title: "Dispatch History",
};

export default function ResponderHistoryPage() {
  return <ResponderWorkspace section="history" />;
}
