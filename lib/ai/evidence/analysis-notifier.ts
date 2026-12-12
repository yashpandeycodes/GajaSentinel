import crypto from "node:crypto";
import type { AiPlanEventPayload } from "@/src/contracts/events.contract";
import type { RealtimeEventBroadcaster } from "@/src/socket/event-broadcaster";

export interface ImageAnalysisFinishedNotification {
  requestId: string;
  evidenceId: string;
  reportId?: string;
  divisionId?: string;
  reporterUserId?: string;
  workflowStatus: "COMPLETED" | "FAILED";
  model: string;
  processedAt: string;
  possibleElephantPresent: boolean | null;
  exactDuplicateDetected: boolean;
  nearDuplicateDetected: boolean;
  duplicateCandidateCount: number;
  requiresHumanVerification: true;
  errorMessage?: string;
}

export interface VoiceAnalysisFinishedNotification {
  requestId: string;
  evidenceId: string;
  reportId?: string;
  divisionId?: string;
  reporterUserId?: string;
  workflowStatus: "COMPLETED" | "FAILED";
  model: string;
  processedAt: string;
  detectedLanguage?: string;
  speechDetected?: boolean;
  requiresHumanVerification: true;
  errorMessage?: string;
}

export interface CorrelationUpdatedNotification {
  correlationId: string;
  divisionId: string;
  targetReportId: string;
  candidateIncidentId: string | null;
  relatedReportIds: string[];
  correlationStatus: string;
  reviewStatus: string;
  centroid?: { latitude: number; longitude: number };
  radiusMeters?: number;
  occurredAt: string;
  requiresOfficerReview: true;
}

export interface EvidenceAnalysisNotifier {
  notifyImageAnalysisFinished(
    event: ImageAnalysisFinishedNotification,
  ): Promise<void>;
  notifyVoiceAnalysisFinished?(
    event: VoiceAnalysisFinishedNotification,
  ): Promise<void>;
  notifyCorrelationUpdated?(
    event: CorrelationUpdatedNotification,
  ): Promise<void>;
  notifyCommanderPlanEvent?(
    eventName: "ai:plan:generated" | "ai:plan:revised",
    payload: AiPlanEventPayload,
  ): Promise<void>;
}

export class NoopEvidenceAnalysisNotifier implements EvidenceAnalysisNotifier {
  async notifyImageAnalysisFinished(): Promise<void> {}
  async notifyVoiceAnalysisFinished(): Promise<void> {}
  async notifyCorrelationUpdated(): Promise<void> {}
  async notifyCommanderPlanEvent(): Promise<void> {}
}

/**
 * Publishes image-analysis completion notifications through the existing
 * `RealtimeEventBroadcaster` interface (Member 3) without spawning a second Socket.IO server.
 * Targets staff division rooms and/or the submitting user's private room—never `:public` rooms.
 */
export class SocketBroadcasterAnalysisNotifier implements EvidenceAnalysisNotifier {
  constructor(private readonly broadcaster: RealtimeEventBroadcaster) {}

  async notifyImageAnalysisFinished(
    event: ImageAnalysisFinishedNotification,
  ): Promise<void> {
    if (!event.divisionId && !event.reporterUserId) {
      return;
    }

    const title =
      event.workflowStatus === "COMPLETED"
        ? "Sighting image analysis ready for officer review"
        : "Sighting image analysis unavailable; manual officer review required";

    const body =
      event.workflowStatus === "COMPLETED"
        ? `Visual evidence triage completed (possibleElephantPresent=${String(event.possibleElephantPresent)}, duplicates=${event.duplicateCandidateCount}). Officer verification required.`
        : `Automated visual triage failed (${event.errorMessage ?? "service unavailable"}). Report remains intact for manual verification.`;

    await this.broadcaster.broadcastNotification({
      eventId: `ai-img-${crypto.randomUUID()}`,
      timestamp: event.processedAt,
      notificationId: `notif-${crypto.randomUUID()}`,
      recipientUserId: event.reporterUserId,
      divisionId: event.divisionId,
      category: "incident",
      severity: event.workflowStatus === "COMPLETED" ? "info" : "warning",
      title,
      body,
      metadata: {
        type: "AI_IMAGE_ANALYSIS_FINISHED",
        requestId: event.requestId,
        evidenceId: event.evidenceId,
        reportId: event.reportId ?? null,
        workflowStatus: event.workflowStatus,
        model: event.model,
        processedAt: event.processedAt,
        possibleElephantPresent: event.possibleElephantPresent,
        exactDuplicateDetected: event.exactDuplicateDetected,
        nearDuplicateDetected: event.nearDuplicateDetected,
        duplicateCandidateCount: event.duplicateCandidateCount,
        requiresHumanVerification: true,
      },
    });
  }

  async notifyVoiceAnalysisFinished(
    event: VoiceAnalysisFinishedNotification,
  ): Promise<void> {
    if (!event.divisionId && !event.reporterUserId) {
      return;
    }

    const title =
      event.workflowStatus === "COMPLETED"
        ? "Sighting voice transcript ready for officer review"
        : "Sighting voice analysis unavailable; manual officer review required";

    const body =
      event.workflowStatus === "COMPLETED"
        ? `Multilingual voice processing completed (lang=${event.detectedLanguage ?? "unknown"}, speechDetected=${String(event.speechDetected)}). Officer verification required.`
        : `Automated voice processing failed (${event.errorMessage ?? "service unavailable"}). Original audio preserved for manual review.`;

    await this.broadcaster.broadcastNotification({
      eventId: `ai-voice-${crypto.randomUUID()}`,
      timestamp: event.processedAt,
      notificationId: `notif-${crypto.randomUUID()}`,
      recipientUserId: event.reporterUserId,
      divisionId: event.divisionId,
      category: "incident",
      severity: event.workflowStatus === "COMPLETED" ? "info" : "warning",
      title,
      body,
      metadata: {
        type: "AI_VOICE_ANALYSIS_FINISHED",
        requestId: event.requestId,
        evidenceId: event.evidenceId,
        reportId: event.reportId ?? null,
        workflowStatus: event.workflowStatus,
        model: event.model,
        processedAt: event.processedAt,
        detectedLanguage: event.detectedLanguage ?? null,
        speechDetected: event.speechDetected ?? null,
        requiresHumanVerification: true,
      },
    });
  }

  async notifyCorrelationUpdated(
    event: CorrelationUpdatedNotification,
  ): Promise<void> {
    if (event.centroid && event.radiusMeters !== undefined) {
      await this.broadcaster.broadcastIncidentClusterUpdated({
        eventId: `ai-corr-${crypto.randomUUID()}`,
        timestamp: event.occurredAt,
        clusterId: event.correlationId,
        divisionId: event.divisionId,
        status: event.reviewStatus === "CONFIRMED_MATCH" ? "corroborated" : "advisory",
        centroid: event.centroid,
        radiusMeters: event.radiusMeters,
        incidentCount: event.relatedReportIds.length + 1,
        verifiedCount: event.reviewStatus === "CONFIRMED_MATCH" ? 1 : 0,
        incidentIds: event.candidateIncidentId ? [event.candidateIncidentId] : [],
        advisoryNote: `AI spatial-temporal correlation (${event.correlationStatus}, review=${event.reviewStatus}) requires officer review.`,
      });
    }

    await this.broadcaster.broadcastNotification({
      eventId: `ai-corr-notif-${crypto.randomUUID()}`,
      timestamp: event.occurredAt,
      notificationId: `notif-${crypto.randomUUID()}`,
      divisionId: event.divisionId,
      category: "incident",
      severity: event.correlationStatus === "strong_candidate_match" ? "warning" : "info",
      title: "AI spatial-temporal correlation candidate updated",
      body: `Report ${event.targetReportId} correlation status: ${event.correlationStatus} (${event.reviewStatus}).`,
      metadata: {
        type: "AI_CORRELATION_UPDATED",
        correlationId: event.correlationId,
        targetReportId: event.targetReportId,
        candidateIncidentId: event.candidateIncidentId,
        relatedReportIds: event.relatedReportIds,
        correlationStatus: event.correlationStatus,
        reviewStatus: event.reviewStatus,
        requiresOfficerReview: true,
      },
    });
  }

  async notifyCommanderPlanEvent(
    eventName: "ai:plan:generated" | "ai:plan:revised",
    payload: AiPlanEventPayload,
  ): Promise<void> {
    await this.broadcaster.broadcastAiPlan(eventName, payload);
  }
}

