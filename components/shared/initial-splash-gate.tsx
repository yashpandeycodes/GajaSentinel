"use client";

import { useEffect, useState, type ReactNode } from "react";
import { SentinelLoader } from "./sentinel-loader";

let hasShownInitialSplash = false;

interface InitialSplashGateProps {
  children: ReactNode;
  durationMs?: number;
}

/**
 * Displays the GAJASENTINEL tactical elephant loader for 2 seconds when the
 * user first opens or refreshes the landing route, then reveals the landing page.
 */
export function InitialSplashGate({
  children,
  durationMs = 2000,
}: InitialSplashGateProps) {
  const [showSplash, setShowSplash] = useState(!hasShownInitialSplash);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    if (hasShownInitialSplash) {
      return;
    }

    const fadeTimer = setTimeout(() => {
      setFadingOut(true);
    }, Math.max(200, durationMs - 260));

    const hideTimer = setTimeout(() => {
      hasShownInitialSplash = true;
      setShowSplash(false);
    }, durationMs);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [durationMs]);

  if (showSplash) {
    return (
      <main
        className={`transition-opacity duration-300 ${
          fadingOut ? "opacity-0" : "opacity-100"
        }`}
      >
        <SentinelLoader />
      </main>
    );
  }

  return <>{children}</>;
}
