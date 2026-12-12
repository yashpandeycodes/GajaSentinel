import type {
  RecommendationLifecycleUpdate,
  RecommendationStorePort,
} from "../../ports/recommendation-store";
import type {
  CommanderRecommendation,
  ModifiedOfficerDecision,
  OfficerDecision,
} from "../../schemas/recommendations";

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * In-memory mock implementation of `RecommendationStorePort`.
 *
 * LIMITATIONS:
 * - Data is temporary and resets whenever the server process restarts.
 * - Not production persistence; does not provide database-level atomicity or durability.
 */
export function createMockRecommendationStoreAdapter(): RecommendationStorePort {
  const recommendations = new Map<string, CommanderRecommendation>();
  const decisionsByRecommendation = new Map<string, OfficerDecision[]>();

  return {
    async getRecommendationById(recommendationId) {
      const rec = recommendations.get(recommendationId);
      return rec ? clone(rec) : null;
    },

    async listRecommendationsByIncident(incidentId) {
      const matches: CommanderRecommendation[] = [];
      for (const rec of recommendations.values()) {
        if (rec.incidentId === incidentId) {
          matches.push(clone(rec));
        }
      }
      return matches.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async saveRecommendation(recommendation) {
      recommendations.set(recommendation.recommendationId, clone(recommendation));
    },

    async updateRecommendationReviewStatus(
      update: RecommendationLifecycleUpdate,
    ) {
      const existing = recommendations.get(update.recommendationId);
      if (!existing) {
        throw new Error(
          `Recommendation "${update.recommendationId}" was not found.`,
        );
      }

      if (update.reviewStatus === "SUPERSEDED") {
        recommendations.set(update.recommendationId, {
          ...clone(existing),
          reviewStatus: "SUPERSEDED",
          supersededByRecommendationId: update.supersededByRecommendationId,
        });
      } else {
        const cloned = clone(existing);
        const base = {
          recommendationId: cloned.recommendationId,
          incidentId: cloned.incidentId,
          triggeredByEventId: cloned.triggeredByEventId,
          situationSummary: cloned.situationSummary,
          priority: cloned.priority,
          affectedSettlements: cloned.affectedSettlements,
          recommendedActions: cloned.recommendedActions,
          responseOptions: cloned.responseOptions,
          reasoning: cloned.reasoning,
          evidenceReferences: cloned.evidenceReferences,
          createdAt: cloned.createdAt,
          ...(cloned.supersedesRecommendationId
            ? { supersedesRecommendationId: cloned.supersedesRecommendationId }
            : {}),
          ...(cloned.originatingOfficerDecisionId
            ? {
                originatingOfficerDecisionId:
                  cloned.originatingOfficerDecisionId,
              }
            : {}),
        };
        recommendations.set(update.recommendationId, {
          ...base,
          reviewStatus: update.reviewStatus,
        });
      }
    },

    async recordOfficerDecision(decision) {
      const existing = recommendations.get(decision.recommendationId);
      if (!existing) {
        throw new Error(
          `Recommendation "${decision.recommendationId}" was not found.`,
        );
      }
      const list = decisionsByRecommendation.get(decision.recommendationId) ?? [];
      list.push(clone(decision));
      decisionsByRecommendation.set(decision.recommendationId, list);
    },

    async applyModifiedDecision(params: {
      decision: ModifiedOfficerDecision;
      revisedRecommendation: CommanderRecommendation;
    }) {
      const { decision, revisedRecommendation } = params;

      if (
        decision.revisedRecommendationId !==
        revisedRecommendation.recommendationId
      ) {
        throw new Error(
          "MODIFIED decision revisedRecommendationId must match revisedRecommendation.recommendationId.",
        );
      }

      if (
        decision.recommendationId !==
        revisedRecommendation.supersedesRecommendationId
      ) {
        throw new Error(
          "MODIFIED decision recommendationId must match revisedRecommendation.supersedesRecommendationId.",
        );
      }

      const original = recommendations.get(decision.recommendationId);
      if (!original) {
        throw new Error(
          `Original recommendation "${decision.recommendationId}" was not found.`,
        );
      }

      recommendations.set(
        revisedRecommendation.recommendationId,
        clone(revisedRecommendation),
      );
      recommendations.set(original.recommendationId, {
        ...clone(original),
        reviewStatus: "SUPERSEDED",
        supersededByRecommendationId: revisedRecommendation.recommendationId,
      });

      const list = decisionsByRecommendation.get(decision.recommendationId) ?? [];
      list.push(clone(decision));
      decisionsByRecommendation.set(decision.recommendationId, list);
    },

    async listOfficerDecisionsByRecommendation(recommendationId) {
      return clone(decisionsByRecommendation.get(recommendationId) ?? []);
    },
  };
}
