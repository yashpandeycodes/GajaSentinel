import type { Metadata } from "next";
import { Suspense } from "react";
import { IncidentDetailView } from "@/components/officer/incident-detail-view";
import { SurfaceCard } from "@/components/shared/surface-card";

export const metadata: Metadata = {
  title: "Incident Details",
};

async function IncidentDetailRouteLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <IncidentDetailView incidentId={id} />;
}

export const instant = false;

export default function OfficerIncidentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <SurfaceCard elevation="raised" padding="lg">
          <p className="text-[13px] text-text-secondary">
            Loading incident record...
          </p>
        </SurfaceCard>
      }
    >
      <IncidentDetailRouteLoader params={params} />
    </Suspense>
  );
}
