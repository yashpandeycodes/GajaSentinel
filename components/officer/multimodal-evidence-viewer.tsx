"use client";

import { useEffect, useState } from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Expand,
  FileAudio,
  FileText,
  Languages,
  MapPin,
  ShieldCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import { SectionHeader } from "@/components/shared/section-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { SurfaceCard } from "@/components/shared/surface-card";
import {
  formatHerdCountLabel,
  formatMovementLabel,
  formatShortTimestamp,
} from "@/lib/operations/lifecycle";
import type { CitizenSighting } from "@/types";
import { OfficerVerificationBadge } from "./incident-badges";

interface MultimodalEvidenceViewerProps {
  sightings: readonly CitizenSighting[];
  fallbackSummary: string;
  fallbackLocation: string;
  fallbackObservedAtIso: string;
  fallbackPhotoPreviewUrl?: string;
  fallbackPhotoFileName?: string;
}

export function MultimodalEvidenceViewer({
  sightings,
  fallbackSummary,
  fallbackLocation,
  fallbackObservedAtIso,
  fallbackPhotoPreviewUrl,
  fallbackPhotoFileName,
}: MultimodalEvidenceViewerProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [enlargedOpen, setEnlargedOpen] = useState(false);

  const safeIndex =
    sightings.length > 0 ? Math.min(selectedIndex, sightings.length - 1) : 0;
  const activeReport = sightings[safeIndex];

  useEffect(() => {
    if (!enlargedOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEnlargedOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [enlargedOpen]);

  return (
    <SurfaceCard elevation="raised" padding="md" className="space-y-4">
      <SectionHeader
        title="Multimodal Evidence Review"
        subtitle="Citizen-reported descriptions, attached media, and location context"
        action={
          sightings.length > 1 ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setSelectedIndex((prev) => Math.max(0, prev - 1))
                }
                disabled={safeIndex === 0}
                aria-label="Previous linked report"
                className="gs-btn-secondary flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-45"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="font-mono text-[11px] text-text-secondary gs-tabular px-1">
                {safeIndex + 1} / {sightings.length}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedIndex((prev) =>
                    Math.min(sightings.length - 1, prev + 1),
                  )
                }
                disabled={safeIndex >= sightings.length - 1}
                aria-label="Next linked report"
                className="gs-btn-secondary flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-45"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : undefined
        }
      />

      {!activeReport ? (
        <div className="gs-surface-soft rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-[12px] font-medium text-text-secondary">
            <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Officer-logged summary (no linked citizen report)</span>
          </div>
          <p className="text-[13px] text-foreground leading-relaxed">
            {fallbackSummary}
          </p>
          <p className="text-[12px] text-text-muted">
            {fallbackLocation} · Observed{" "}
            {formatShortTimestamp(fallbackObservedAtIso)}
          </p>
          {fallbackPhotoPreviewUrl && (
            <div className="rounded-xl border border-border bg-surface p-3 space-y-1.5">
              <div className="overflow-hidden rounded-lg border border-border bg-[#EEF1EA]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={fallbackPhotoPreviewUrl}
                  alt={fallbackPhotoFileName ?? "Officer-attached evidence preview"}
                  className="max-h-52 w-full object-contain"
                />
              </div>
              <p className="text-[11px] text-text-muted">
                {fallbackPhotoFileName ?? "Attached evidence"} · Session preview
                only
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Associated Report Selector Tabs when multiple reports exist */}
          {sightings.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {sightings.map((report, idx) => (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`rounded-xl px-3 py-1.5 text-[12px] font-mono transition-colors ${
                    idx === safeIndex
                      ? "bg-primary-soft text-primary font-semibold border border-[#C6DBC9]"
                      : "gs-surface-soft text-text-secondary hover:text-foreground"
                  }`}
                >
                  {report.id}
                </button>
              ))}
            </div>
          )}

          {/* Text & Observation Context */}
          <div className="gs-surface-soft rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] font-semibold text-foreground">
                  {activeReport.id}
                </span>
                <OfficerVerificationBadge
                  status={activeReport.verificationStatus}
                />
                {activeReport.isDemo && (
                  <StatusBadge tone="neutral">
                    {activeReport.isSampleAsset
                      ? "Sample asset"
                      : "Session demo upload"}
                  </StatusBadge>
                )}
              </div>
              <span className="font-mono text-[11px] text-text-muted gs-tabular">
                Observed {formatShortTimestamp(activeReport.observedAtIso)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[12px] text-text-secondary">
              <div className="flex items-center gap-1.5">
                <MapPin
                  className="h-3.5 w-3.5 text-primary shrink-0"
                  aria-hidden="true"
                />
                <span>{activeReport.localityName}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Users
                  className="h-3.5 w-3.5 text-primary shrink-0"
                  aria-hidden="true"
                />
                <span>{formatHerdCountLabel(activeReport.elephantCount)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Compass
                  className="h-3.5 w-3.5 text-primary shrink-0"
                  aria-hidden="true"
                />
                <span>{formatMovementLabel(activeReport.movementDirection)}</span>
              </div>
            </div>

            {activeReport.hasGpsCoordinates && (
              <p className="text-[11px] text-text-muted font-mono">
                Device GPS captured by reporter
                {activeReport.gpsAccuracyMeters !== undefined
                  ? ` (accuracy ±${activeReport.gpsAccuracyMeters} m)`
                  : ""}
                {" · Personal contact fields redacted"}
              </p>
            )}

            <div className="border-t border-border pt-2.5">
              <p className="text-[11px] font-medium text-text-muted">
                Citizen-reported description
              </p>
              <p className="mt-1 text-[13px] text-foreground leading-relaxed">
                {activeReport.description?.trim() ||
                  "No written description accompanied this submission."}
              </p>
            </div>
          </div>

          {/* Photo & Audio Evidence Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Photographic Evidence Viewer */}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
                  <Camera className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Photographic evidence
                </span>
                {activeReport.hasPhotoEvidence && (
                  <button
                    type="button"
                    onClick={() => setEnlargedOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary-soft/60 transition-colors"
                  >
                    <Expand className="h-3 w-3" aria-hidden="true" />
                    <span>Enlarge</span>
                  </button>
                )}
              </div>

              {activeReport.photoPreviewUrl ? (
                <div className="space-y-1.5">
                  <div className="overflow-hidden rounded-lg border border-border bg-[#EEF1EA]">
                    {/* Session-only object URL */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeReport.photoPreviewUrl}
                      alt={`Sighting photograph for ${activeReport.id}`}
                      className="h-44 w-full object-contain"
                    />
                  </div>
                  <p className="text-[11px] text-text-muted truncate">
                    {activeReport.photoFileName ?? "Uploaded photograph"} ·
                    Session preview only
                  </p>
                </div>
              ) : activeReport.hasPhotoEvidence ? (
                <div className="space-y-1.5">
                  <div className="flex h-44 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-secondary/70 p-4 text-center">
                    <Camera
                      className="h-6 w-6 text-olive mb-1.5"
                      aria-hidden="true"
                    />
                    <p className="text-[12px] font-medium text-foreground">
                      Demonstration sample frame
                    </p>
                    <p className="mt-0.5 text-[11px] text-text-muted">
                      {activeReport.photoFileName ?? "sample-still-frame.svg"} —
                      Illustrative asset (no genuine citizen photo attached)
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex h-44 flex-col items-center justify-center rounded-lg border border-border-subtle bg-surface-secondary/40 p-4 text-center">
                  <Camera
                    className="h-5 w-5 text-text-muted mb-1"
                    aria-hidden="true"
                  />
                  <p className="text-[12px] font-medium text-text-secondary">
                    No photograph submitted
                  </p>
                  <p className="mt-0.5 text-[11px] text-text-muted">
                    Reporter submitted observation without image attachment.
                  </p>
                </div>
              )}
            </div>

            {/* Voice Evidence Viewer */}
            <div className="rounded-xl border border-border bg-surface p-3.5 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
                  <FileAudio
                    className="h-3.5 w-3.5 text-primary"
                    aria-hidden="true"
                  />
                  Voice description
                </span>
                {activeReport.hasVoiceEvidence &&
                  activeReport.voiceDurationSeconds !== undefined && (
                    <span className="font-mono text-[11px] text-text-muted gs-tabular">
                      00:{String(activeReport.voiceDurationSeconds).padStart(2, "0")}
                    </span>
                  )}
              </div>

              {activeReport.audioPreviewUrl ? (
                <div className="space-y-2 my-auto">
                  <audio
                    controls
                    src={activeReport.audioPreviewUrl}
                    className="w-full h-10"
                    aria-label={`Voice recording for ${activeReport.id}`}
                  />
                  <p className="text-[11px] text-text-muted">
                    Session-submitted audio preview (held in browser memory only).
                  </p>
                </div>
              ) : activeReport.hasVoiceEvidence ? (
                <div className="rounded-lg border border-dashed border-border bg-surface-secondary/70 p-3.5 my-auto text-center">
                  <p className="text-[12px] font-medium text-foreground">
                    Sample voice clip metadata ({activeReport.voiceDurationSeconds ?? 15}s)
                  </p>
                  <p className="mt-1 text-[11px] text-text-muted">
                    Audio stream playback requires backend media storage or a live
                    session recording from Citizen reporting.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-border-subtle bg-surface-secondary/40 p-3.5 my-auto text-center">
                  <p className="text-[12px] font-medium text-text-secondary">
                    No audio recording available
                  </p>
                  <p className="mt-1 text-[11px] text-text-muted">
                    Reporter submitted details without voice recording.
                  </p>
                </div>
              )}

              <p className="text-[11px] text-text-muted border-t border-border-subtle pt-2">
                Multimodal media storage integrates via signed Cloudinary URLs in
                production.
              </p>
            </div>
          </div>

          {/* Video Evidence Section */}
          {(activeReport.videoPreviewUrl || activeReport.hasVideoEvidence) && (
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
                  <Video className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Video Evidence
                </span>
                <span className="text-[11px] text-text-muted">
                  {activeReport.videoPreviewUrl ? "Playback ready" : "Metadata only"}
                </span>
              </div>
              {activeReport.videoPreviewUrl ? (
                <video
                  controls
                  src={activeReport.videoPreviewUrl}
                  className="w-full rounded-lg border border-border bg-black/90 max-h-64"
                  aria-label={`Video evidence for ${activeReport.id}`}
                />
              ) : (
                <div className="rounded-lg border border-dashed border-border bg-surface-secondary/70 p-4 text-center">
                  <p className="text-[12px] font-medium text-foreground">
                    Video clip attached to sighting report
                  </p>
                  <p className="mt-1 text-[11px] text-text-muted">
                    Video playback becomes available once media storage URLs are synced.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Voice Transcript & Odia/English Summary Panel */}
          {(activeReport.voiceTranscript ||
            activeReport.voiceTranslatedTranscript ||
            activeReport.odiaSummary ||
            activeReport.detectedLanguage) && (
            <div className="gs-surface-soft rounded-xl border border-border p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
                  <Languages className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Voice Transcript &amp; Odia/English Summary
                </span>
                {activeReport.detectedLanguage && (
                  <StatusBadge tone="neutral">
                    Detected: {activeReport.detectedLanguage}
                  </StatusBadge>
                )}
              </div>

              {activeReport.voiceTranscript && (
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-text-muted">
                    Original transcript
                  </p>
                  <p className="text-[13px] text-foreground leading-relaxed">
                    {activeReport.voiceTranscript}
                  </p>
                </div>
              )}

              {activeReport.voiceTranslatedTranscript && (
                <div className="space-y-1 border-t border-border-subtle pt-2.5">
                  <p className="text-[11px] font-medium text-text-muted">
                    English translation / operational summary
                  </p>
                  <p className="text-[13px] text-text-secondary leading-relaxed">
                    {activeReport.voiceTranslatedTranscript}
                  </p>
                </div>
              )}

              {activeReport.odiaSummary && (
                <div className="space-y-1 border-t border-border-subtle pt-2.5">
                  <p className="text-[11px] font-medium text-text-muted">
                    Odia citizen summary (ଓଡ଼ିଆ ସାରାଂଶ)
                  </p>
                  <p className="text-[13px] text-text-secondary leading-relaxed">
                    {activeReport.odiaSummary}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Officer AI Override Summary if recorded */}
          {activeReport.aiOverrides && (
            <div className="rounded-xl border border-[#CADCCA] bg-primary-soft/60 p-3.5 space-y-1.5 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Officer AI Interpretation Override
                </span>
                {activeReport.aiOverrides.overriddenAtIso && (
                  <span className="font-mono text-[11px] text-text-muted gs-tabular">
                    {formatShortTimestamp(activeReport.aiOverrides.overriddenAtIso)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-3 text-text-secondary">
                {activeReport.aiOverrides.species && (
                  <span>Species: {activeReport.aiOverrides.species}</span>
                )}
                {activeReport.aiOverrides.elephantCount !== undefined && (
                  <span>Count: {activeReport.aiOverrides.elephantCount}</span>
                )}
                {activeReport.aiOverrides.duplicateOverride && (
                  <span>
                    Duplicate: {activeReport.aiOverrides.duplicateOverride}
                  </span>
                )}
              </div>
              {activeReport.aiOverrides.officerComment && (
                <p className="text-foreground">
                  {activeReport.aiOverrides.officerComment}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Accessible Full-Size Image Lightbox */}
      {enlargedOpen && activeReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged sighting evidence"
        >
          <div className="gs-surface-raised w-full max-w-2xl rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[12px] font-semibold text-foreground">
                  {activeReport.id} · {activeReport.localityName}
                </p>
                <p className="text-[11px] text-text-muted">
                  {activeReport.photoPreviewUrl
                    ? "Session-submitted image"
                    : "Demonstration sample frame"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEnlargedOpen(false)}
                aria-label="Close enlarged view"
                className="gs-btn-secondary flex h-8 w-8 items-center justify-center rounded-xl"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {activeReport.photoPreviewUrl ? (
              <div className="overflow-hidden rounded-xl border border-border bg-[#EEF1EA]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeReport.photoPreviewUrl}
                  alt={`Enlarged photograph for ${activeReport.id}`}
                  className="max-h-[70vh] w-full object-contain"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-surface-secondary p-8 text-center">
                <p className="text-[14px] font-medium text-foreground">
                  Illustrative Sample Media Placeholder
                </p>
                <p className="mt-1 text-[12px] text-text-secondary">
                  File reference: {activeReport.photoFileName ?? "sample-frame.svg"}
                </p>
                <p className="mt-2 text-[12px] text-text-muted">
                  Upload a photograph in the Citizen portal during this session to
                  inspect full-size binary image rendering here.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}
