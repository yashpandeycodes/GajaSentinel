"use client";

import type { HerdCountOption, MovementDirection, SightingDraft } from "@/types";
import type { CitizenMessages } from "@/lib/i18n/citizen-messages";

interface SightingDetailsProps {
  draft: SightingDraft;
  messages: CitizenMessages;
  fieldErrors: Record<string, string>;
  onChange: (updater: (prev: SightingDraft) => SightingDraft) => void;
  onClearError: (field: string) => void;
}

const COUNT_OPTIONS: readonly HerdCountOption[] = [
  "1",
  "2_TO_3",
  "4_TO_6",
  "7_PLUS",
  "UNKNOWN",
];

const DIRECTION_OPTIONS: readonly MovementDirection[] = [
  "NORTH",
  "SOUTH",
  "EAST",
  "WEST",
  "STATIONARY",
  "UNKNOWN",
];

export function SightingDetails({
  draft,
  messages,
  fieldErrors,
  onChange,
  onClearError,
}: SightingDetailsProps) {
  return (
    <div className="space-y-5">
      <h2 className="text-[17px] font-semibold text-foreground">
        {messages.reportForm.details.sectionTitle}
      </h2>

      {/* Date and time of observation */}
      <div>
        <label
          htmlFor="sighting-observed-at"
          className="block text-[13px] font-medium text-foreground mb-1"
        >
          {messages.reportForm.details.observedAtLabel}
        </label>
        <input
          id="sighting-observed-at"
          type="datetime-local"
          value={draft.observedAtIso}
          onChange={(event) => {
            const value = event.target.value;
            onClearError("observedAtIso");
            onChange((prev) => ({ ...prev, observedAtIso: value }));
          }}
          aria-invalid={Boolean(fieldErrors.observedAtIso)}
          aria-describedby={
            fieldErrors.observedAtIso
              ? "sighting-observed-at-error"
              : "sighting-observed-at-hint"
          }
          className={`gs-surface-recessed h-11 w-full sm:max-w-xs rounded-xl px-3.5 text-[14px] text-foreground ${
            fieldErrors.observedAtIso ? "border-danger" : ""
          }`}
        />
        <p
          id="sighting-observed-at-hint"
          className="mt-1 text-[12px] text-text-muted"
        >
          {messages.reportForm.details.observedAtHint}
        </p>
        {fieldErrors.observedAtIso && (
          <p
            id="sighting-observed-at-error"
            className="mt-1 text-[12px] font-medium text-danger"
          >
            {fieldErrors.observedAtIso}
          </p>
        )}
      </div>

      {/* Elephant count */}
      <fieldset>
        <legend className="block text-[13px] font-medium text-foreground mb-2">
          {messages.reportForm.details.countLabel}
        </legend>
        <div className="flex flex-wrap gap-2">
          {COUNT_OPTIONS.map((option) => {
            const selected = draft.elephantCount === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  onChange((prev) => ({ ...prev, elephantCount: option }))
                }
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-[13px] font-medium border transition-colors ${
                  selected
                    ? "bg-primary-soft text-primary border-[#B7D0BC]"
                    : "gs-btn-secondary"
                }`}
              >
                {messages.labels.herdCount[option]}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Approximate location or village */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="sighting-locality"
            className="block text-[13px] font-medium text-foreground mb-1"
          >
            {messages.reportForm.details.localityLabel}
          </label>
          <input
            id="sighting-locality"
            type="text"
            required
            value={draft.location.localityName}
            onChange={(event) => {
              const value = event.target.value;
              onClearError("localityName");
              onChange((prev) => ({
                ...prev,
                location: { ...prev.location, localityName: value },
              }));
            }}
            placeholder={messages.reportForm.details.localityPlaceholder}
            aria-invalid={Boolean(fieldErrors.localityName)}
            aria-describedby={
              fieldErrors.localityName ? "sighting-locality-error" : undefined
            }
            className={`gs-surface-recessed h-11 w-full rounded-xl px-3.5 text-[14px] text-foreground placeholder:text-text-muted ${
              fieldErrors.localityName ? "border-danger" : ""
            }`}
          />
          {fieldErrors.localityName && (
            <p
              id="sighting-locality-error"
              className="mt-1 text-[12px] font-medium text-danger"
            >
              {fieldErrors.localityName}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="sighting-district"
            className="block text-[13px] font-medium text-foreground mb-1"
          >
            {messages.reportForm.details.districtLabel}
          </label>
          <input
            id="sighting-district"
            type="text"
            value={draft.location.districtOrBlock ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              onChange((prev) => ({
                ...prev,
                location: { ...prev.location, districtOrBlock: value },
              }));
            }}
            placeholder={messages.reportForm.details.districtPlaceholder}
            className="gs-surface-recessed h-11 w-full rounded-xl px-3.5 text-[14px] text-foreground placeholder:text-text-muted"
          />
        </div>
      </div>

      {/* Movement direction */}
      <fieldset>
        <legend className="block text-[13px] font-medium text-foreground mb-2">
          {messages.reportForm.details.directionLabel}
        </legend>
        <div className="flex flex-wrap gap-2">
          {DIRECTION_OPTIONS.map((dir) => {
            const selected = draft.movementDirection === dir;
            return (
              <button
                key={dir}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  onChange((prev) => ({ ...prev, movementDirection: dir }))
                }
                className={`min-h-[40px] rounded-xl px-3 py-2 text-[13px] font-medium border transition-colors ${
                  selected
                    ? "bg-primary-soft text-primary border-[#B7D0BC]"
                    : "gs-btn-secondary"
                }`}
              >
                {messages.labels.direction[dir]}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Description */}
      <div>
        <label
          htmlFor="sighting-description"
          className="block text-[13px] font-medium text-foreground mb-1"
        >
          {messages.reportForm.details.descriptionLabel}
        </label>
        <textarea
          id="sighting-description"
          rows={3}
          value={draft.description}
          onChange={(event) => {
            const value = event.target.value;
            onChange((prev) => ({ ...prev, description: value }));
          }}
          placeholder={messages.reportForm.details.descriptionPlaceholder}
          className="gs-surface-recessed w-full rounded-xl p-3.5 text-[14px] text-foreground placeholder:text-text-muted leading-relaxed"
        />
      </div>
    </div>
  );
}
