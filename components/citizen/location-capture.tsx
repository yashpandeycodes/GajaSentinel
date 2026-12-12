"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, LocateFixed, RefreshCw } from "lucide-react";
import type { CitizenMessages } from "@/lib/i18n/citizen-messages";
import type { CapturedGpsCoordinates, SightingLocation } from "@/types";

interface LocationCaptureProps {
  location: SightingLocation;
  messages: CitizenMessages;
  localityError?: string;
  onChangeLocation: (location: SightingLocation) => void;
  onClearLocalityError: () => void;
}

type GpsStatus = "idle" | "loading" | "captured" | "denied" | "timeout" | "unavailable";

export function LocationCapture({
  location,
  messages,
  localityError,
  onChangeLocation,
  onClearLocalityError,
}: LocationCaptureProps) {
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>(
    location.gps ? "captured" : "idle",
  );
  const [gpsErrorText, setGpsErrorText] = useState<string | null>(null);

  const requestCurrentLocation = () => {
    setGpsErrorText(null);

    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus("unavailable");
      setGpsErrorText(
        "Geolocation is unavailable in this browser. Use the manual locality field below.",
      );
      return;
    }

    setGpsStatus("loading");

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const captured: CapturedGpsCoordinates = {
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6)),
          accuracyMeters: Number.isFinite(position.coords.accuracy)
            ? Math.round(position.coords.accuracy)
            : undefined,
          capturedAtIso: new Date().toISOString(),
          source: "BROWSER_GEOLOCATION",
        };
        setGpsStatus("captured");
        onChangeLocation({
          ...location,
          gps: captured,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus("denied");
          setGpsErrorText(
            "Location permission was denied. You can continue by entering the village or landmark name manually.",
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsStatus("timeout");
          setGpsErrorText(
            "Location request timed out. You can retry GPS or rely on the manual locality field.",
          );
        } else {
          setGpsStatus("unavailable");
          setGpsErrorText(
            "Unable to read device coordinates. Please verify the manual locality name below.",
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      },
    );
  };

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-[15px] font-semibold text-foreground">
          {messages.reportForm.evidence.locationTitle}
        </h3>
        <p className="mt-0.5 text-[12px] text-text-secondary leading-relaxed">
          {messages.reportForm.evidence.locationAccuracyNote}
        </p>
      </div>

      <div className="gs-surface-soft rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={gpsStatus === "loading"}
            onClick={requestCurrentLocation}
            className="gs-btn-secondary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium disabled:opacity-70"
          >
            {gpsStatus === "loading" ? (
              <>
                <Loader2
                  className="h-4 w-4 animate-spin text-primary"
                  aria-hidden="true"
                />
                <span>{messages.reportForm.evidence.locatingLabel}</span>
              </>
            ) : (
              <>
                <LocateFixed
                  className="h-4 w-4 text-primary"
                  aria-hidden="true"
                />
                <span>
                  {messages.reportForm.evidence.useCurrentLocationButton}
                </span>
              </>
            )}
          </button>

          {(gpsStatus === "denied" ||
            gpsStatus === "timeout" ||
            gpsStatus === "unavailable") && (
            <button
              type="button"
              onClick={requestCurrentLocation}
              className="gs-btn-secondary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-medium"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{messages.reportForm.evidence.retryLocationButton}</span>
            </button>
          )}
        </div>

        {location.gps && (
          <div className="rounded-xl border border-[#C5DFCF] bg-[#E6F2EB] p-3 text-[12px] text-[#226644] dark:border-success/35 dark:bg-success/15 dark:text-[#7CE0AD] space-y-1">
            <div className="flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{messages.reportForm.evidence.gpsCapturedLabel}</span>
            </div>
            <div className="font-mono text-[12px] gs-tabular">
              {location.gps.latitude.toFixed(5)}°,{" "}
              {location.gps.longitude.toFixed(5)}°
              {location.gps.accuracyMeters !== undefined &&
                ` · ${messages.reportForm.evidence.accuracyLabel}: ±${location.gps.accuracyMeters} m`}
            </div>
          </div>
        )}

        {gpsErrorText && (
          <p role="alert" className="text-[12px] font-medium text-warning">
            {gpsErrorText}
          </p>
        )}

        {/* Distinction between device GPS and actual sighting location */}
        <label className="flex items-start gap-2.5 text-[13px] text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={location.observationDiffersFromCurrentGps}
            onChange={(event) =>
              onChangeLocation({
                ...location,
                observationDiffersFromCurrentGps: event.target.checked,
              })
            }
            className="mt-1 h-4 w-4 rounded border-border accent-primary"
          />
          <span>{messages.reportForm.evidence.differsToggleLabel}</span>
        </label>

        {/* Manual locality correction / fallback */}
        <div>
          <label
            htmlFor="location-manual-locality"
            className="block text-[13px] font-medium text-foreground mb-1"
          >
            {messages.reportForm.evidence.manualFallbackLabel}
          </label>
          <input
            id="location-manual-locality"
            type="text"
            value={location.localityName}
            onChange={(event) => {
              onClearLocalityError();
              onChangeLocation({
                ...location,
                localityName: event.target.value,
              });
            }}
            placeholder={messages.reportForm.details.localityPlaceholder}
            aria-invalid={Boolean(localityError)}
            className={`gs-surface-recessed h-11 w-full rounded-xl px-3.5 text-[14px] text-foreground placeholder:text-text-muted ${
              localityError ? "border-danger" : ""
            }`}
          />
          <p className="mt-1 text-[12px] text-text-muted">
            {messages.reportForm.evidence.manualCorrectionHint}
          </p>
          {localityError && (
            <p className="mt-1 text-[12px] font-medium text-danger">
              {localityError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
