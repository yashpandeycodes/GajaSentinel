import type { Metadata } from "next";
import { OfficerLiveMapView } from "@/components/officer/officer-live-map-view";

export const metadata: Metadata = {
  title: "Live Operations Map",
};

export const instant = false;

export default function OfficerMapPage() {
  return <OfficerLiveMapView />;
}
