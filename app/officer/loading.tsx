import { SentinelLoader } from "@/components/shared/sentinel-loader";

export default function OfficerLoading() {
  return (
    <SentinelLoader
      fullScreen={false}
      subtitle="Synchronizing Forest Operations, PostGIS & AI Commander…"
    />
  );
}
