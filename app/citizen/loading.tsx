import { SentinelLoader } from "@/components/shared/sentinel-loader";

export default function CitizenLoading() {
  return (
    <SentinelLoader
      fullScreen={false}
      subtitle="Loading Citizen safety alerts & sighting console…"
    />
  );
}
