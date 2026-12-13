/**
 * Provisional Citizen Reporting & Safety Alert TypeScript contracts (Milestone 03).
 * Backend payload shapes must be aligned with Member 2's API contract before integration.
 */

export type ReportStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "VERIFIED"
  | "UNABLE_TO_VERIFY"
  | "RESOLVED";

export type VerificationStatus =
  | "PENDING_VERIFICATION"
  | "UNDER_REVIEW"
  | "VERIFIED"
  | "UNABLE_TO_VERIFY"
  | "RESOLVED";

export type HerdCountOption =
  | "1"
  | "2_TO_3"
  | "4_TO_6"
  | "7_PLUS"
  | "UNKNOWN";

export type MovementDirection =
  | "NORTH"
  | "SOUTH"
  | "EAST"
  | "WEST"
  | "STATIONARY"
  | "UNKNOWN";

export interface CapturedGpsCoordinates {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  capturedAtIso: string;
  source: "BROWSER_GEOLOCATION" | "MANUAL_PIN";
}

export interface SightingLocation {
  localityName: string;
  districtOrBlock?: string;
  forestDivision?: string;
  matchedGeofence?: string;
  reverseLookupSource?: string;
  gps?: CapturedGpsCoordinates;
  observationDiffersFromCurrentGps: boolean;
}

export interface SightingImageEvidence {
  file: File;
  previewUrl: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
}

export interface SightingVoiceEvidence {
  blob: Blob;
  previewUrl: string;
  durationSeconds: number;
  mimeType: string;
  fileName?: string;
  fileSizeBytes?: number;
  source?: "MICROPHONE" | "FILE_UPLOAD";
}

export interface SightingVideoEvidence {
  file: File;
  previewUrl: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
}

export interface SightingEvidence {
  image?: SightingImageEvidence;
  video?: SightingVideoEvidence;
  audio?: SightingVoiceEvidence;
}

export interface SightingDraft {
  observedAtIso: string;
  elephantCount: HerdCountOption;
  location: SightingLocation;
  movementDirection: MovementDirection;
  description: string;
  evidence: SightingEvidence;
}

export interface SightingReport {
  id: string;
  reporterUserId: string;
  observedAtIso: string;
  submittedAtIso: string;
  elephantCount: HerdCountOption;
  localityName: string;
  districtOrBlock?: string;
  hasGpsCoordinates: boolean;
  gpsAccuracyMeters?: number;
  movementDirection: MovementDirection;
  description?: string;
  hasPhotoEvidence: boolean;
  hasVideoEvidence?: boolean;
  hasVoiceEvidence: boolean;
  voiceDurationSeconds?: number;
  submissionStatus: "SUBMITTED" | "DEMO_SUBMITTED";
  verificationStatus: VerificationStatus;
  reportStatus: ReportStatus;
  officerNote?: string;
  isDemo: boolean;
}

export type SafetyAlertSeverity = "HIGH" | "ADVISORY" | "RESOLVED";

export type AlertAckResponseType = "RECEIVED" | "UNDERSTOOD" | "NEED_ASSISTANCE";

export interface AlertAckStats {
  received: number;
  understood: number;
  needAssistance: number;
  total: number;
}

export interface SafetyAlert {
  id: string;
  severity: SafetyAlertSeverity;
  affectedLocality: string;
  publishedAtLabel: string;
  publishedAtIso: string;
  title: string;
  summary: string;
  guidanceSteps: readonly string[];
  isActive: boolean;
  isDemo: boolean;
  acknowledgedByUser?: boolean;
  acknowledgedAtIso?: string;
  odiaTitle?: string;
  odiaMessage?: string;
  affectedVillages?: string[];
  expiryIso?: string;
  status?: "ACTIVE" | "CANCELLED";
  ackResponseType?: AlertAckResponseType;
  myResponseType?: AlertAckResponseType;
  ackStats?: AlertAckStats;
}

export interface SubmissionResult {
  report: SightingReport;
  isDemo: boolean;
  notice: string;
  voiceTranscript?: string;
  voiceTranslatedSummary?: string;
  voiceOdiaSummary?: string;
  voiceDetectedLanguage?: string;
  imageAssessmentSummary?: string;
}

export type SubmissionConfirmationData = SubmissionResult;
