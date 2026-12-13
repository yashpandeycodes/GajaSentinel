import type { SightingDraft } from "@/types";

export const CITIZEN_UPLOAD_CONFIG = {
  maxImageSizeBytes: 5 * 1024 * 1024, // 5 MB configurable cap
  allowedImageMimeTypes: [
    "image/jpeg",
    "image/png",
    "image/webp",
  ] as readonly string[],
  maxVideoSizeBytes: 25 * 1024 * 1024, // 25 MB short clip cap
  allowedVideoMimeTypes: [
    "video/mp4",
    "video/webm",
    "video/quicktime",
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

export function validateVideoFile(file: File): string | null {
  if (!CITIZEN_UPLOAD_CONFIG.allowedVideoMimeTypes.includes(file.type)) {
    return "Unsupported video type. Upload an MP4, WebM, or MOV clip.";
  }
  if (file.size > CITIZEN_UPLOAD_CONFIG.maxVideoSizeBytes) {
    const maxMb = Math.round(
      CITIZEN_UPLOAD_CONFIG.maxVideoSizeBytes / (1024 * 1024),
    );
    return `Video exceeds ${maxMb} MB limit. Choose a shorter clip.`;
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
