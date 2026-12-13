import { describe, expect, it } from "vitest";
import { createAIRuntime } from "../../lib/ai";
import {
  buildFallbackBriefing,
  buildFallbackCommanderPlan,
  buildFallbackIncidentSummary,
  isFallbackEligibleError,
} from "../../lib/ai/services/fallback-intelligence";
import type {
  IncidentSummarizationInput,
  SituationBriefingInput,
} from "../../lib/ai/schemas/intelligence.schemas";

describe("Member 4 — Dynamic Replanning, Situation Briefing, Audit Logs & Fallbacks", () => {
  it("classifies recoverable Gemini upstream/rate/config errors for fallback", () => {
    expect(
      isFallbackEligibleError({
        code: "GEMINI_NOT_CONFIGURED",
        message: "Missing key",
        retryable: false,
      }),
    ).toBe(true);
    expect(
      isFallbackEligibleError({
        code: "QUOTA_EXCEEDED",
        message: "Quota exhausted",
        retryable: true,
      }),
    ).toBe(true);
    expect(
      isFallbackEligibleError({
        code: "SAFETY_BLOCKED",
        message: "Blocked",
        retryable: false,
      }),
    ).toBe(false);
    expect(
      isFallbackEligibleError({
        code: "VALIDATION_ERROR",
        message: "Bad payload",
        retryable: false,
      }),
    ).toBe(false);
  });

  it("builds safe officer-gated deterministic fallbacks for briefing, replanning, and summary", () => {
    const briefInput: SituationBriefingInput = {
      divisionId: "Odisha Forest Division",
      shiftWindowLabel: "Night Watch",
      activeIncidents: [
        {
          incidentId: "inc-1",
          title: "Chandaka Corridor Herd",
          description: "3 elephants near canal road",
          latitude: 20.365,
          longitude: 85.79,
          riskLevel: "HIGH",
          status: "VERIFIED",
          updatedAt: "2026-12-12T10:00:00.000Z",
        },
      ],
      pendingReportsCount: 2,
      availablePatrolCount: 3,
      busyPatrolCount: 1,
      activeObstructionsCount: 1,
      recentAlertsCount: 1,
    };

    const brief = buildFallbackBriefing(briefInput, "QUOTA_EXCEEDED");
    expect(brief.overallThreatLevel).toBe("HIGH");
    expect(brief.requiresOfficerApproval).toBe(true);
    expect(brief.advisoryOnly).toBe(true);
    expect(brief.hotspotSummaries).toHaveLength(1);
    expect(brief.publicAdvisoryDrafts[0]?.requiresOfficerApproval).toBe(true);

    const replan = buildFallbackCommanderPlan({
      incidentId: "inc-1",
      incidentTitle: "Chandaka Corridor Herd",
      incidentDescription: "3 elephants near canal road",
      divisionId: "Odisha Forest Division",
      priority: "high",
      verified: true,
      triggerEventId: "evt-replan-1",
      triggerReason: "ROUTE_OBSTRUCTED",
      candidates: [
        {
          responderId: "resp-1",
          teamName: "Rapid Unit Alpha",
          divisionId: "Odisha Forest Division",
          status: "available",
          eligible: true,
          suitabilityScore: 88,
          distanceMeters: 3100,
          estimatedTravelMinutes: 9,
          isStraightLineApprox: true,
          distanceLabel: "~3.1 km (straight-line approx)",
          routeFeasible: true,
          obstructedByIds: [],
          activeAssignmentCount: 0,
          maxWorkload: 2,
          reasons: ["Available patrol unit"],
        },
      ],
      existingPlansCount: 1,
      obstructions: [
        { id: "obs-1", description: "Fallen sal tree", severity: "blocking" },
      ],
      reason: "TIMEOUT",
    });

    expect(replan.planVersion).toBe(2);
    expect(replan.approvalStatus).toBe("PENDING_REVIEW");
    expect(replan.requiresOfficerApproval).toBe(true);
    expect(replan.recommendedTeams[0]?.teamId).toBe("resp-1");
    expect(replan.communityAlertDraft.requiresOfficerApproval).toBe(true);

    const sumInput: IncidentSummarizationInput = {
      incidentId: "inc-1",
      title: "Chandaka Corridor Herd",
      status: "VERIFIED",
      riskLevel: "HIGH",
      verified: true,
      location: { lat: 20.365, lng: 85.79 },
      triggerReason: "MANUAL_REGENERATION",
      reports: [
        {
          reportId: "rep-1",
          description: "Herd crossing",
          status: "VERIFIED",
          observedAt: "2026-12-12T09:50:00.000Z",
          elephantCount: 3,
          sourceType: "CITIZEN_REPORT",
        },
      ],
      unifiedExtractions: [],
      imageAnalyses: [],
      voiceTranscripts: [],
      nearbySettlements: [],
      assignments: [],
      historicalEvents: [],
      timelineNotes: [],
    };
    const fallbackSummary = buildFallbackIncidentSummary(sumInput, "GEMINI_NOT_CONFIGURED");
    expect(fallbackSummary.modelName).toBe("gajasentinel-summary-v1");
    expect(fallbackSummary.advisoryOnly).toBe(true);
    expect(fallbackSummary.elephantCountSummary.maxReported).toBe(3);
  });

  it("records AI audit trail safely without leaking secrets when Gemini fails", async () => {
    const runtime = createAIRuntime({
      disableRedis: true,
      geminiOptions: { envOverrides: { GEMINI_API_KEY: "" } },
    });

    const health = await runtime.geminiClient.checkHealth();
    await runtime.auditService.recordOperation({
      operation: "HEALTH_CHECK",
      response: health,
      context: { actorUserId: "off-1", actorRole: "OFFICER" },
      requiresHumanApproval: false,
      outputSummary: "unconfigured check",
    });

    const recent = await runtime.auditService.listRecentAudits(10);
    expect(recent.length).toBeGreaterThanOrEqual(1);
    expect(recent[0]?.operation).toBe("HEALTH_CHECK");
    expect(recent[0]?.advisoryOnly).toBe(true);
  });
});
