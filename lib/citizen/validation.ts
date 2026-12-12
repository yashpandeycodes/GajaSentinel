import type { SightingDraft } from "@/types";

export const CITIZEN_UPLOAD_CONFIG = {
  maxImageSizeBytes: 5 * 1024 * 1024, // 5 MB configurable cap
  allowedImageMimeTypes: [
    "image/jpeg",
    "image/png",
    "image/webp",
  ] as readonly string[],
  maxVoiceDurationSeconds: 120,
} as const;

export interface SightingValidationResult {
  valid: boolean;
  fieldErrors: Record<string, string>;
}

export function validateImageFile(file: File): string | null {
  if (!CITIZEN_UPLOAD_CONFIG.allowedImageMimeTypes.includes(file.type)) {
    return "Unsupported file type. Upload a JPG, PNG, or WebP photograph.";
  }
  if (file.size > CITIZEN_UPLOAD_CONFIG.maxImageSizeBytes) {
    const maxMb = Math.round(
      CITIZEN_UPLOAD_CONFIG.maxImageSizeBytes / (1024 * 1024),
    );
    return `Photograph exceeds ${maxMb} MB limit. Choose a smaller image.`;
  }
  return null;
}

export function validateSightingDetailsStep(
  draft: Pick<SightingDraft, "observedAtIso" | "location">,
): SightingValidationResult {
  const fieldErrors: Record<string, string> = {};

  if (!draft.observedAtIso || Number.isNaN(Date.parse(draft.observedAtIso))) {
    fieldErrors.observedAtIso = "Enter a valid observation date and time.";
  } else {
    const observedMs = Date.parse(draft.observedAtIso);
    // Allow 5-minute clock skew buffer
    if (observedMs > Date.now() + 5 * 60 * 1000) {
      fieldErrors.observedAtIso =
        "Observation time cannot be in the future.";
    }
  }

  const locality = draft.location.localityName.trim();
  if (!locality) {
    fieldErrors.localityName =
      "Enter an approximate village, road, or landmark name.";
  } else if (locality.length < 3) {
    fieldErrors.localityName =
      "Location description must be at least 3 characters.";
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    fieldErrors,
  };
}

export function validateFullSightingDraft(
  draft: SightingDraft,
): SightingValidationResult {
  return validateSightingDetailsStep({
    observedAtIso: draft.observedAtIso,
    location: draft.location,
  });
}
