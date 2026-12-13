"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Compass,
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Trees,
} from "lucide-react";
import { OdishaLeafletMap } from "@/components/map/odisha-leaflet-map";
import { API_ENDPOINTS } from "@/lib/api/endpoints";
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
type PermissionStateLabel = "granted" | "prompt" | "denied" | "unknown";

interface ReverseGeoResponse {
  success?: boolean;
  village?: string | null;
  villageDistanceMeters?: number | null;
  district?: string | null;
  forestDivision?: string;
  matchedGeofence?: string | null;
  displayLabel?: string;
  source?: string;
  identifiedAtIso?: string;
}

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
  const [permissionState, setPermissionState] =
    useState<PermissionStateLabel>("unknown");
  const [gpsErrorText, setGpsErrorText] = useState<string | null>(null);
  const [resolvingGeo, setResolvingGeo] = useState(false);
  const [showPinMap, setShowPinMap] = useState(Boolean(location.gps));
  const [manualLat, setManualLat] = useState(
    location.gps ? String(location.gps.latitude) : "20.8400",
  );
  const [manualLng, setManualLng] = useState(
    location.gps ? String(location.gps.longitude) : "85.1100",
  );

  const locationRef = useRef(location);
  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  const autoAttemptedRef = useRef(false);

  const applyReverseGeocoding = useCallback(
    async (
      captured: CapturedGpsCoordinates,
      differsFromDevice: boolean,
    ) => {
      const baseLoc: SightingLocation = {
        ...locationRef.current,
        gps: captured,
        observationDiffersFromCurrentGps: differsFromDevice,
      };
      onChangeLocation(baseLoc);
      setManualLat(String(captured.latitude));
      setManualLng(String(captured.longitude));

      setResolvingGeo(true);
      try {
        const res = await fetch(API_ENDPOINTS.geo.reverse, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            latitude: captured.latitude,
            longitude: captured.longitude,
          }),
        });
        const data = (await res.json().catch(() => null)) as
          | ReverseGeoResponse
          | null;

        if (res.ok && data?.success) {
          const identifiedLocality =
            data.village?.trim() ||
            locationRef.current.localityName.trim() ||
            data.displayLabel?.trim() ||
            "";
          if (identifiedLocality) {
            onClearLocalityError();
          }
          onChangeLocation({
            ...baseLoc,
            localityName: identifiedLocality || baseLoc.localityName,
            districtOrBlock:
              data.district?.trim() || baseLoc.districtOrBlock || "",
            forestDivision:
              data.forestDivision?.trim() || baseLoc.forestDivision,
            matchedGeofence: data.matchedGeofence ?? undefined,
            reverseLookupSource: data.source,
          });
        }
      } catch {
        // Offline / reverse lookup optional
      } finally {
        setResolvingGeo(false);
      }
    },
    [onChangeLocation, onClearLocalityError],
  );

  const requestCurrentLocation = useCallback(() => {
    setGpsErrorText(null);

    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus("unavailable");
      setGpsErrorText(
        "Geolocation is unavailable in this browser. Drop a pin on the map or enter your village manually.",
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
        setPermissionState("granted");
        setGpsStatus("captured");
        setShowPinMap(true);
        void applyReverseGeocoding(
          captured,
          locationRef.current.observationDiffersFromCurrentGps,
        );
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setPermissionState("denied");
          setGpsStatus("denied");
          setShowPinMap(true);
          setGpsErrorText(
            "Location permission was denied. Enable browser location access or click the map below to place a manual pin.",
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsStatus("timeout");
          setGpsErrorText(
            "Location request timed out. Retry GPS or drop a manual pin on the map below.",
          );
        } else {
          setGpsStatus("unavailable");
          setGpsErrorText(
            "Unable to read device coordinates. Place a manual pin on the map or enter the locality below.",
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      },
    );
  }, [applyReverseGeocoding]);

  // Monitor location permission state and auto-capture GPS if already granted
  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    const perms = navigator.permissions;
    if (!perms?.query) return;

    void perms
      .query({ name: "geolocation" })
      .then((status) => {
        if (!active) return;
        setPermissionState(status.state as PermissionStateLabel);
        if (
          status.state === "granted" &&
          !locationRef.current.gps &&
          !autoAttemptedRef.current
        ) {
          autoAttemptedRef.current = true;
          requestCurrentLocation();
        }
        status.onchange = () => {
          if (!active) return;
          setPermissionState(status.state as PermissionStateLabel);
        };
      })
      .catch(() => {
        // Permissions API unsupported in older browsers
      });

    return () => {
      active = false;
    };
  }, [requestCurrentLocation]);

  const handleManualPinSelect = (lat: number, lng: number) => {
    setGpsErrorText(null);
    const captured: CapturedGpsCoordinates = {
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      capturedAtIso: new Date().toISOString(),
      source: "MANUAL_PIN",
    };
    setGpsStatus("captured");
    void applyReverseGeocoding(captured, true);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-foreground">
            {messages.reportForm.evidence.locationTitle}
          </h3>
          <p className="mt-0.5 text-[12px] text-text-secondary leading-relaxed">
            {messages.reportForm.evidence.locationAccuracyNote}
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-secondary/70 px-2.5 py-1 text-[11px] font-medium text-text-secondary">
          <ShieldAlert className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          GPS Permission:{" "}
          <strong className="uppercase text-foreground">{permissionState}</strong>
        </span>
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

          <button
            type="button"
            onClick={() => setShowPinMap((prev) => !prev)}
            className="gs-btn-secondary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-medium"
          >
            <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{showPinMap ? "Hide Pin Map" : "Correct Pin on Map"}</span>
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
          <div className="rounded-xl border border-[#C5DFCF] bg-[#E6F2EB] p-3 text-[12px] text-[#226644] dark:border-success/35 dark:bg-success/15 dark:text-[#7CE0AD] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {location.gps.source === "MANUAL_PIN"
                    ? "Manual map pin recorded"
                    : messages.reportForm.evidence.gpsCapturedLabel}
                </span>
              </span>
              <span className="font-mono text-[11px] opacity-90">
                Recorded {new Date(location.gps.capturedAtIso).toLocaleTimeString()}
              </span>
            </div>

            <div className="font-mono text-[12px] gs-tabular">
              {location.gps.latitude.toFixed(5)}°,{" "}
              {location.gps.longitude.toFixed(5)}°
              {location.gps.accuracyMeters !== undefined &&
                ` · ${messages.reportForm.evidence.accuracyLabel}: ±${location.gps.accuracyMeters} m`}
            </div>

            {resolvingGeo ? (
              <p className="inline-flex items-center gap-1.5 text-[11px] opacity-90">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                <span>Identifying Village, District &amp; Forest Division via PostGIS...</span>
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                {location.localityName ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/70 dark:bg-black/25 px-2 py-0.5 font-medium">
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    Village: {location.localityName}
                  </span>
                ) : null}
                {location.districtOrBlock ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/70 dark:bg-black/25 px-2 py-0.5 font-medium">
                    <Compass className="h-3 w-3" aria-hidden="true" />
                    District: {location.districtOrBlock}
                  </span>
                ) : null}
                {location.forestDivision ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/70 dark:bg-black/25 px-2 py-0.5 font-medium">
                    <Trees className="h-3 w-3" aria-hidden="true" />
                    Division: {location.forestDivision}
                  </span>
                ) : null}
                {location.matchedGeofence ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/70 dark:bg-black/25 px-2 py-0.5 font-medium">
                    Zone: {location.matchedGeofence}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        )}

        {gpsErrorText && (
          <p role="alert" className="text-[12px] font-medium text-warning">
            {gpsErrorText}
          </p>
        )}

        {/* Interactive Manual Pin Correction Map & Coordinate Inputs */}
        {showPinMap && (
          <div className="space-y-2.5 rounded-xl border border-border bg-surface/60 p-3">
            <p className="text-[12px] text-text-secondary">
              Click anywhere on the Odisha map to move the sighting pin and
              auto-identify Village, District, and Forest Division:
            </p>
            <OdishaLeafletMap
              heightClass="h-[240px]"
              center={
                location.gps
                  ? [location.gps.latitude, location.gps.longitude]
                  : [20.84, 85.11]
              }
              zoom={location.gps ? 11 : 8}
              pinMarker={
                location.gps
                  ? {
                      lat: location.gps.latitude,
                      lng: location.gps.longitude,
                      label: location.localityName || "Sighting Pin",
                    }
                  : null
              }
              focusTarget={
                location.gps
                  ? {
                      lat: location.gps.latitude,
                      lng: location.gps.longitude,
                      zoom: 11,
                    }
                  : null
              }
              onMapClick={({ lat, lng }) => handleManualPinSelect(lat, lng)}
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="text-[11px] text-text-secondary">
                Pin Latitude
                <input
                  type="number"
                  step="0.000001"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                  className="gs-surface-recessed mt-1 h-8 w-full rounded-lg px-2.5 font-mono text-[12px] text-foreground"
                />
              </label>
              <label className="text-[11px] text-text-secondary">
                Pin Longitude
                <input
                  type="number"
                  step="0.000001"
                  value={manualLng}
                  onChange={(e) => setManualLng(e.target.value)}
                  className="gs-surface-recessed mt-1 h-8 w-full rounded-lg px-2.5 font-mono text-[12px] text-foreground"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => {
                    const lat = Number(manualLat);
                    const lng = Number(manualLng);
                    if (
                      Number.isFinite(lat) &&
                      Number.isFinite(lng) &&
                      lat >= -90 &&
                      lat <= 90 &&
                      lng >= -180 &&
                      lng <= 180
                    ) {
                      handleManualPinSelect(lat, lng);
                    }
                  }}
                  className="gs-btn-secondary h-8 w-full rounded-lg px-3 text-[12px] font-medium"
                >
                  Apply Manual Pin
                </button>
              </div>
            </div>
          </div>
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

        {/* Manual locality & district correction */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          </div>

          <div>
            <label
              htmlFor="location-district-input"
              className="block text-[13px] font-medium text-foreground mb-1"
            >
              District / Block (Auto-identified)
            </label>
            <input
              id="location-district-input"
              type="text"
              value={location.districtOrBlock ?? ""}
              onChange={(event) =>
                onChangeLocation({
                  ...location,
                  districtOrBlock: event.target.value,
                })
              }
              placeholder="e.g., Mayurbhanj, Angul, Dhenkanal"
              className="gs-surface-recessed h-11 w-full rounded-xl px-3.5 text-[14px] text-foreground placeholder:text-text-muted"
            />
          </div>
        </div>
        <p className="text-[12px] text-text-muted">
          {messages.reportForm.evidence.manualCorrectionHint}
        </p>
        {localityError && (
          <p className="text-[12px] font-medium text-danger">{localityError}</p>
        )}
      </div>
    </div>
  );
}
