import { SentinelLoader } from "@/components/shared/sentinel-loader";

export default function ResponderLoading() {
  return (
    <SentinelLoader
      fullScreen={false}
      subtitle="Loading Field Responder dispatches & live GPS telemetry…"
    />
  );
}
