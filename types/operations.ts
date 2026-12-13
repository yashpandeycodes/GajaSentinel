import type { HerdCountOption, MovementDirection, VerificationStatus } from "./citizen";

/**
 * Provisional Milestone 04 Officer Operations & Incident Management contracts.
 * Field names and enum literals must be verified against Member 2's API contract
 * before production integration.
 */

export type IncidentPriority =
  | "CRITICAL"
  | "HIGH"
  | "MODERATE"
  | "LOW"
  | "UNASSESSED";

export type OfficerVerificationStatus =
  | "PENDING_REVIEW"
  | "UNDER_REVIEW"
  | "VERIFIED"
  | "UNABLE_TO_VERIFY"
  | "MORE_INFO_REQUIRED"
  | "REJECTED";

export type OperationalStatus =
  | "OPEN"
  | "AWAITING_ASSIGNMENT"
  | "ASSIGNED"
  | "RESPONDING"
  | "MONITORING"
  | "RESOLVED";

export type IncidentSourceType =
  | "CITIZEN_REPORT"
  | "OFFICER_LOG"
  | "PATROL_UNIT"
  | "CORRIDOR_WATCH";

export type EvidenceAssessmentStatus =
  | "NOT_REQUESTED"
  | "QUEUED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED"
  | "INSUFFICIENT_EVIDENCE";

export type RelatedSightingStatus = "SUGGESTED" | "CONFIRMED" | "DISMISSED";

export type ResponderAvailabilityStatus =
  | "AVAILABLE"
  | "ASSIGNED"
  | "RESPONDING"
  | "OFF_DUTY";

export type IncidentEventActorType =
  | "CITIZEN"
  | "OFFICER"
  | "RESPONDER"
  | "AI_ASSISTANT"
  | "SYSTEM";

export type IncidentEventType =
  | "SIGHTING_RECEIVED"
  | "INCIDENT_LOGGED"
  | "ASSESSMENT_UPDATED"
  | "REVIEW_STARTED"
  | "VERIFICATION_UPDATED"
  | "RELATED_SIGHTING_UPDATED"
  | "PRIORITY_UPDATED"
  | "RESPONDER_ASSIGNED"
  | "STATUS_UPDATED"
  | "INCIDENT_RESOLVED";

/**
 * Officer-facing view of a citizen-submitted sighting report.
 * Keeps citizen report ID distinct from the operational incident ID and
 * omits unnecessary citizen contact details.
 */
export interface CitizenSighting {
  id: string;
  reporterUserId: string;
  observedAtIso: string;
  submittedAtIso: string;
  localityName: string;
  districtOrBlock?: string;
  elephantCount: HerdCountOption;
  movementDirection: MovementDirection;
  description?: string;
  hasGpsCoordinates: boolean;
  gpsAccuracyMeters?: number;
  hasPhotoEvidence: boolean;
  /** Session-only object URL for photos uploaded in the active browser tab. */
  photoPreviewUrl?: string;
  photoFileName?: string;
  photoMimeType?: string;
  hasVideoEvidence?: boolean;
  /** Session-only or signed media URL for video clips attached to the sighting. */
  videoPreviewUrl?: string;
  hasVoiceEvidence: boolean;
  /** Session-only object URL for audio recorded in the active browser tab. */
  audioPreviewUrl?: string;
  voiceDurationSeconds?: number;
  voiceTranscript?: string;
  voiceTranslatedTranscript?: string;
  odiaSummary?: string;
  detectedLanguage?: string;
  aiOverrides?: {
    species?: string;
    elephantCount?: number;
    officerComment?: string;
    duplicateOverride?: "CONFIRMED_DUPLICATE" | "NOT_DUPLICATE";
    overriddenAtIso?: string;
    overriddenBy?: string;
    correctedTranscript?: string;
  };
  verificationStatus: OfficerVerificationStatus;
  citizenVerificationStatus: VerificationStatus;
  officerNote?: string;
  linkedIncidentId?: string;
  isDemo: boolean;
  /** True for seeded placeholder assets (as opposed to live session uploads). */
  isSampleAsset?: boolean;
}

export interface EvidenceAssessment {
  status: EvidenceAssessmentStatus;
  summary?: string;
  possibleSpecies?: string;
  estimatedCountLabel?: string;
  evidenceQuality?: "CLEAR" | "PARTIAL" | "LOW_LIGHT" | "LIMITED";
  contextualObservations: readonly string[];
  limitations: readonly string[];
  uncertainties: readonly string[];
  suggestedVerificationSteps: readonly string[];
  assessedAtIso?: string;
  errorReason?: string;
  confidence?: number;
  confidenceBreakdown?: {
    imageEvidence?: number;
    voiceInterpretation?: number;
    locationAccuracy?: number;
    reportConsistency?: number;
    incidentCorrelation?: number;
  };
  isDemo: boolean;
}

export interface RelatedSighting {
  id: string;
  reportId: string;
  observedAtIso: string;
  localityName: string;
  elephantCount: HerdCountOption;
  verificationStatus: OfficerVerificationStatus;
  associationReason: string;
  associationStatus: RelatedSightingStatus;
  description?: string;
  isDemo: boolean;
}

export interface SettlementExposure {
  id: string;
  settlementName: string;
  generalLocation: string;
  estimatedProximityLabel: string;
  exposureAssessment: string;
  assessedAtIso: string;
  dataSource: string;
  uncertaintyNote: string;
  isDemo: boolean;
}

export interface ResponderSummary {
  id: string;
  unitCode: string;
  name: string;
  operationalArea: string;
  availability: ResponderAvailabilityStatus;
  currentIncidentId?: string;
  currentIncidentCode?: string;
  lastLocationUpdateIso?: string;
  lastKnownSectorLabel?: string;
  isDemo: boolean;
}

export interface ResponderAssignment {
  id: string;
  incidentId: string;
  responderId: string;
  unitCode: string;
  responderName: string;
  status: "ACTIVE" | "ACKNOWLEDGED" | "COMPLETED" | "REJECTED" | "CANCELLED";
  instructions: string;
  assignedAtIso: string;
  assignedBy: string;
  acknowledgedAtIso?: string;
  rejectionReason?: string;
  acceptedAtIso?: string;
  arrivedAtIso?: string;
  completedAtIso?: string;
  isDemo: boolean;
}

export interface IncidentEvent {
  id: string;
  incidentId: string;
  type: IncidentEventType;
  timestampIso: string;
  actorType: IncidentEventActorType;
  actorLabel: string;
  title: string;
  description: string;
  referenceId?: string;
  isDemo: boolean;
}

export interface Incident {
  id: string;
  code: string;
  title: string;
  generalLocation: string;
  districtOrArea: string;
  coordinatesLabel?: string;
  observedAtIso: string;
  reportedAtIso: string;
  updatedAtIso: string;
  priority: IncidentPriority;
  verificationStatus: OfficerVerificationStatus;
  operationalStatus: OperationalStatus;
  sourceType: IncidentSourceType;
  elephantCount: HerdCountOption;
  movementDirection: MovementDirection;
  summary: string;
  associatedReportIds: readonly string[];
  primaryReportId?: string;
  assignedResponderId?: string;
  activeAssignment?: ResponderAssignment;
  assignmentHistory?: readonly ResponderAssignment[];
  evidenceAssessment: EvidenceAssessment;
  relatedSightings: readonly RelatedSighting[];
  settlementExposures: readonly SettlementExposure[];
  verificationNote?: string;
  resolutionNote?: string;
  /** Session-only officer-attached preview image (never persisted to storage). */
  officerPhotoPreviewUrl?: string;
  officerPhotoFileName?: string;
  isDemo: boolean;
}

export type IncidentSortOption =
  | "MOST_RECENT"
  | "OLDEST"
  | "HIGHEST_PRIORITY"
  | "RECENTLY_UPDATED";

export type IncidentDateRangeFilter = "ALL" | "LAST_24H" | "LAST_7D";

export interface IncidentFilters {
  query: string;
  priority: IncidentPriority | "ALL";
  verificationStatus: OfficerVerificationStatus | "ALL";
  operationalStatus: OperationalStatus | "ALL";
  assignmentFilter: "ALL" | "ASSIGNED" | "UNASSIGNED";
  districtOrArea: string;
  dateRange: IncidentDateRangeFilter;
  sortBy: IncidentSortOption;
}

export interface LogIncidentDraft {
  title: string;
  observedAtIso: string;
  localityName: string;
  districtOrBlock: string;
  elephantCount: HerdCountOption;
  movementDirection: MovementDirection;
  description: string;
  initialPriority: IncidentPriority;
  verifyAtCreation: boolean;
  photoPreviewUrl?: string;
  photoFileName?: string;
  photoMimeType?: string;
}
