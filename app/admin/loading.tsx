import { SentinelLoader } from "@/components/shared/sentinel-loader";

export default function AdminLoading() {
  return (
    <SentinelLoader
      fullScreen={false}
      subtitle="Loading governance roster & subsystem diagnostics…"
    />
  );
}
