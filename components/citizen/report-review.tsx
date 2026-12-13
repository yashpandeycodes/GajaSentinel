"use client";

import { Edit3, MapPin, Mic, Image as ImageIcon, Video } from "lucide-react";
import type { CitizenMessages } from "@/lib/i18n/citizen-messages";
import type { SightingDraft } from "@/types";

interface ReportReviewProps {
  draft: SightingDraft;
  messages: CitizenMessages;
  onEditStep: (step: 1 | 2) => void;
}

export function ReportReview({
  draft,
  messages,
  onEditStep,
}: ReportReviewProps) {
  const formattedObserved = Number.isNaN(Date.parse(draft.observedAtIso))
    ? draft.observedAtIso
    : new Date(draft.observedAtIso).toLocaleString();

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[17px] font-semibold text-foreground">
          {messages.reportForm.review.sectionTitle}
        </h2>
        <p className="mt-0.5 text-[13px] text-text-secondary">
          {messages.reportForm.review.sectionSubtitle}
        </p>
      </div>

      {/* Observation Details Review */}
      <div className="gs-surface-soft rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
          <span className="text-[13px] font-semibold text-foreground">
            {messages.reportForm.review.observationGroup}
          </span>
          <button
            type="button"
            onClick={() => onEditStep(1)}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:text-primary-hover"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{messages.reportForm.review.editSection}</span>
          </button>
        </div>

        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[13px]">
          <div>
            <dt className="text-[11px] text-text-muted">
              {messages.reportForm.details.observedAtLabel}
            </dt>
            <dd className="font-medium text-foreground gs-tabular">
              {formattedObserved}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-text-muted">
              {messages.reportForm.details.countLabel}
            </dt>
            <dd className="font-medium text-foreground">
              {messages.labels.herdCount[draft.elephantCount]}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-text-muted">
              {messages.reportForm.details.directionLabel}
            </dt>
            <dd className="font-medium text-foreground">
              {messages.labels.direction[draft.movementDirection]}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-text-muted">
              {messages.reportForm.details.descriptionLabel}
            </dt>
            <dd className="text-text-secondary">
              {draft.description.trim() ||
                messages.reportForm.review.noDescription}
            </dd>
          </div>
        </dl>
      </div>

      {/* Evidence Review */}
      <div className="gs-surface-soft rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
          <span className="text-[13px] font-semibold text-foreground">
            {messages.reportForm.review.evidenceGroup}
          </span>
          <button
            type="button"
            onClick={() => onEditStep(2)}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:text-primary-hover"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{messages.reportForm.review.editSection}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-[13px]">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
              <ImageIcon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{messages.reportForm.evidence.photoTitle}</span>
            </div>
            {draft.evidence.image ? (
              <div className="space-y-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={draft.evidence.image.previewUrl}
                  alt="Attached sighting photo"
                  className="h-28 w-full rounded-xl object-cover border border-border"
                />
                <p className="text-[11px] text-text-muted truncate">
                  {draft.evidence.image.fileName}
                </p>
              </div>
            ) : (
              <p className="text-[12px] text-text-muted">
                {messages.reportForm.review.noPhotoAttached}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
              <Mic className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{messages.reportForm.evidence.voiceTitle}</span>
            </div>
            {draft.evidence.audio ? (
              <div className="space-y-1.5">
                <audio
                  controls
                  src={draft.evidence.audio.previewUrl}
                  className="w-full h-9"
                />
                <p className="font-mono text-[11px] text-text-muted gs-tabular">
                  {draft.evidence.audio.durationSeconds}s recorded
                </p>
              </div>
            ) : (
              <p className="text-[12px] text-text-muted">
                {messages.reportForm.review.noVoiceAttached}
              </p>
            )}
          </div>
        </div>

        {draft.evidence.video ? (
          <div className="border-t border-border-subtle pt-3 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
              <Video className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Video Clip</span>
            </div>
            <video
              controls
              src={draft.evidence.video.previewUrl}
              className="max-h-40 w-full rounded-xl bg-black/80"
            />
            <p className="text-[11px] text-text-muted truncate">
              {draft.evidence.video.fileName}
            </p>
          </div>
        ) : null}
      </div>

      {/* Location Review */}
      <div className="gs-surface-soft rounded-2xl p-4 space-y-2">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
          <span className="text-[13px] font-semibold text-foreground">
            {messages.reportForm.review.locationGroup}
          </span>
          <button
            type="button"
            onClick={() => onEditStep(2)}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:text-primary-hover"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{messages.reportForm.review.editSection}</span>
          </button>
        </div>

        <div className="flex items-start gap-2 text-[13px]">
          <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium text-foreground">
              {draft.location.localityName}
              {draft.location.districtOrBlock
                ? ` · ${draft.location.districtOrBlock}`
                : ""}
              {draft.location.forestDivision
                ? ` · ${draft.location.forestDivision}`
                : ""}
            </p>
            {draft.location.gps ? (
              <p className="font-mono text-[12px] text-text-secondary gs-tabular">
                {messages.reportForm.review.gpsAttached}:{" "}
                {draft.location.gps.latitude.toFixed(5)}°,{" "}
                {draft.location.gps.longitude.toFixed(5)}°
                {draft.location.gps.accuracyMeters !== undefined
                  ? ` (±${draft.location.gps.accuracyMeters} m)`
                  : ""}
                {draft.location.gps.source === "MANUAL_PIN"
                  ? " · Manual pin"
                  : ""}
                {draft.location.observationDiffersFromCurrentGps
                  ? " (Sighting differs from current device GPS)"
                  : ""}
              </p>
            ) : (
              <p className="text-[12px] text-text-muted">
                {messages.reportForm.review.gpsNotAttached}
              </p>
            )}
          </div>
        </div>
      </div>

      <p className="text-[12px] text-text-muted leading-relaxed">
        {messages.reportForm.review.submissionNote}
      </p>
    </div>
  );
}
