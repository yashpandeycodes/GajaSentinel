import { LandingPage } from "@/components/landing/landing-page";
import { InitialSplashGate } from "@/components/shared/initial-splash-gate";

export default function RootEntryPage() {
  return (
    <InitialSplashGate durationMs={2000}>
      <LandingPage />
    </InitialSplashGate>
  );
}
