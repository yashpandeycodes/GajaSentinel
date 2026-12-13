"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Plus, X } from "lucide-react";
import { EvidenceUploader } from "@/components/citizen/evidence-uploader";
import { getCitizenMessages } from "@/lib/i18n/citizen-messages";
import type {
  HerdCountOption,
  Incident,
  IncidentPriority,
  LogIncidentDraft,
  MovementDirection,
  SightingImageEvidence,
} from "@/types";

interface LogIncidentModalProps {
  open: boolean;
  isDemo: boolean;
  onClose: () => void;
  onCreateIncident: (
    draft: LogIncidentDraft,
  ) => Promise<{ ok: boolean; incident?: Incident; errorMessage?: string }>;
}

function getDefaultLocalDateTime(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60 * 1000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function LogIncidentModal({
  open,
  isDemo,
  onClose,
  onCreateIncident,
}: LogIncidentModalProps) {
  const [title, setTitle] = useState("");
  const [observedAtLocal, setObservedAtLocal] = useState(getDefaultLocalDateTime);
  const [localityName, setLocalityName] = useState("");
  const [districtOrBlock, setDistrictOrBlock] = useState("Division Alpha");
  const [elephantCount, setElephantCount] =
    useState<HerdCountOption>("UNKNOWN");
  const [movementDirection, setMovementDirection] =
    useState<MovementDirection>("UNKNOWN");
  const [initialPriority, setInitialPriority] =
    useState<IncidentPriority>("MODERATE");
  const [description, setDescription] = useState("");
  const [verifyAtCreation, setVerifyAtCreation] = useState(false);
  const [image, setImage] = useState<SightingImageEvidence | undefined>(
    undefined,
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 5) {
      setError("Enter a concise incident title (at least 5 characters).");
      return;
    }
    if (localityName.trim().length < 3) {
      setError("Enter the general location, sector, or village name.");
      return;
    }
    if (description.trim().length < 6) {
      setError("Provide brief situational notes for responding units.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const parsedDate = new Date(observedAtLocal);
      const observedAtIso = Number.isNaN(parsedDate.getTime())
        ? new Date().toISOString()
        : parsedDate.toISOString();

      const res = await onCreateIncident({
        title: title.trim(),
        observedAtIso,
        localityName: localityName.trim(),
        districtOrBlock: districtOrBlock.trim(),
        elephantCount,
        movementDirection,
        description: description.trim(),
        initialPriority,
        verifyAtCreation,
        photoPreviewUrl: image?.previewUrl,
        photoFileName: image?.fileName,
        photoMimeType: image?.mimeType,
      });

      if (!res.ok) {
        setError(res.errorMessage ?? "Unable to create incident entry.");
      } else {
        setTitle("");
        setLocalityName("");
        setDescription("");
        setVerifyAtCreation(false);
        setImage(undefined);
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-foreground/35 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-incident-title"
    >
      <div className="gs-surface-raised flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl p-5">
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3.5">
          <div>
            <p className="text-[12px] font-medium text-primary">
              Forest Officer · Operational Log
            </p>
            <h2
              id="log-incident-title"
              className="mt-0.5 text-[18px] font-semibold text-foreground"
            >
              Log New Incident
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Log Incident dialog"
            className="gs-btn-secondary flex h-8 w-8 items-center justify-center rounded-xl"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1"
        >
          {isDemo && (
            <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-secondary/75 px-3 py-2 text-[12px] text-text-secondary">
              <AlertTriangle
                className="h-3.5 w-3.5 text-warning shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Demo Mode: Creates an in-session demonstration incident entry.
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="officer-inc-title"
              className="block text-[13px] font-medium text-foreground mb-1"
            >
              Incident title <span className="text-danger">*</span>
            </label>
            <input
              id="officer-inc-title"
              type="text"
              value={title}
              onChange={(event) => {
                setError(null);
                setTitle(event.target.value);
              }}
              placeholder="e.g. Herd crossing reported near Sector B2 boundary"
              className="gs-surface-recessed h-10 w-full rounded-xl px-3.5 text-[13px] text-foreground placeholder:text-text-muted"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="officer-inc-location"
                className="block text-[13px] font-medium text-foreground mb-1"
              >
                General location / locality <span className="text-danger">*</span>
              </label>
              <input
                id="officer-inc-location"
                type="text"
                value={localityName}
                onChange={(event) => {
                  setError(null);
                  setLocalityName(event.target.value);
                }}
                placeholder="e.g. Kapilas Eastern Forest Track"
                className="gs-surface-recessed h-10 w-full rounded-xl px-3.5 text-[13px] text-foreground placeholder:text-text-muted"
              />
            </div>

            <div>
              <label
                htmlFor="officer-inc-district"
                className="block text-[13px] font-medium text-foreground mb-1"
              >
                Sector / operational area
              </label>
              <input
                id="officer-inc-district"
                type="text"
                value={districtOrBlock}
                onChange={(event) => setDistrictOrBlock(event.target.value)}
                className="gs-surface-recessed h-10 w-full rounded-xl px-3.5 text-[13px] text-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="officer-inc-time"
                className="block text-[13px] font-medium text-foreground mb-1"
              >
                Observation time
              </label>
              <input
                id="officer-inc-time"
                type="datetime-local"
                value={observedAtLocal}
                onChange={(event) => setObservedAtLocal(event.target.value)}
                className="gs-surface-recessed h-10 w-full rounded-xl px-3 text-[13px] text-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="officer-inc-count"
                className="block text-[13px] font-medium text-foreground mb-1"
              >
                Estimated herd size
              </label>
              <select
                id="officer-inc-count"
                value={elephantCount}
                onChange={(event) =>
                  setElephantCount(event.target.value as HerdCountOption)
                }
                className="gs-surface-recessed h-10 w-full rounded-xl px-3 text-[13px] text-foreground"
              >
                <option value="UNKNOWN">Unknown</option>
                <option value="1">1 elephant</option>
                <option value="2_TO_3">2–3 elephants</option>
                <option value="4_TO_6">4–6 elephants</option>
                <option value="7_PLUS">7+ elephants</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="officer-inc-priority"
                className="block text-[13px] font-medium text-foreground mb-1"
              >
                Initial priority
              </label>
              <select
                id="officer-inc-priority"
                value={initialPriority}
                onChange={(event) =>
                  setInitialPriority(event.target.value as IncidentPriority)
                }
                className="gs-surface-recessed h-10 w-full rounded-xl px-3 text-[13px] text-foreground"
              >
                <option value="UNASSESSED">Unassessed</option>
                <option value="LOW">Low</option>
                <option value="MODERATE">Moderate</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="officer-inc-direction"
                className="block text-[13px] font-medium text-foreground mb-1"
              >
                Observed direction
              </label>
              <select
                id="officer-inc-direction"
                value={movementDirection}
                onChange={(event) =>
                  setMovementDirection(event.target.value as MovementDirection)
                }
                className="gs-surface-recessed h-10 w-full rounded-xl px-3 text-[13px] text-foreground"
              >
                <option value="UNKNOWN">Unknown</option>
                <option value="NORTH">North</option>
                <option value="SOUTH">South</option>
                <option value="EAST">East</option>
                <option value="WEST">West</option>
                <option value="STATIONARY">Stationary</option>
              </select>
            </div>

            <div className="flex items-end pb-1.5">
              <label className="flex items-start gap-2.5 text-[12px] text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifyAtCreation}
                  onChange={(event) => setVerifyAtCreation(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                />
                <span>
                  Record officer verification decision at creation (otherwise
                  starts as Pending review)
                </span>
              </label>
            </div>
          </div>

          <div>
            <label
              htmlFor="officer-inc-desc"
              className="block text-[13px] font-medium text-foreground mb-1"
            >
              Operational summary <span className="text-danger">*</span>
            </label>
            <textarea
              id="officer-inc-desc"
              rows={3}
              value={description}
              onChange={(event) => {
                setError(null);
                setDescription(event.target.value);
              }}
              placeholder="Patrol call-in context, track location, or terrain notes..."
              className="gs-surface-recessed w-full rounded-xl p-3 text-[13px] text-foreground placeholder:text-text-muted"
            />
          </div>

          {/* Reused Citizen Evidence Uploader */}
          <EvidenceUploader
            image={image}
            messages={getCitizenMessages("en")}
            onSelectImage={setImage}
          />

          {error && (
            <p role="alert" className="text-[12px] font-medium text-danger">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-3.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="gs-btn-secondary rounded-xl px-4 py-2 text-[13px] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="gs-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-medium"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? "Logging..." : "Create incident"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
