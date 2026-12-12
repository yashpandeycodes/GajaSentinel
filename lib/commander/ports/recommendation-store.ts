import type {
  CommanderRecommendation,
  ModifiedOfficerDecision,
  OfficerDecision,
  ReviewStatus,
} from "../schemas/recommendations";

export type RecommendationLifecycleUpdate =
  | {
      recommendationId: string;
      reviewStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
      supersededByRecommendationId?: never;
    }
  | {
      recommendationId: string;
      reviewStatus: "SUPERSEDED";
      supersededByRecommendationId: string;
    };

/**
 * Persistence contract for Commander recommendations and officer decisions.
 *
 * Kept strictly separate from `OperationalDataPort`, which remains read-only.
 */
export interface RecommendationStorePort {
  getRecommendationById(
    recommendationId: string,
  ): Promise<CommanderRecommendation | null>;

  listRecommendationsByIncident(
    incidentId: string,
  ): Promise<CommanderRecommendation[]>;

  saveRecommendation(recommendation: CommanderRecommendation): Promise<void>;

  updateRecommendationReviewStatus(
    update: RecommendationLifecycleUpdate,
  ): Promise<void>;

  recordOfficerDecision(decision: OfficerDecision): Promise<void>;

  /**
   * Atomically applies a MODIFIED officer decision lifecycle:
   * 1. Saves the revised recommendation (with its new recommendationId).
   * 2. Transitions the original recommendation to SUPERSEDED pointing to the revised ID.
   * 3. Records the MODIFIED OfficerDecision against the original recommendation.
   */
  applyModifiedDecision(params: {
    decision: ModifiedOfficerDecision;
    revisedRecommendation: CommanderRecommendation;
  }): Promise<void>;

  listOfficerDecisionsByRecommendation(
    recommendationId: string,
  ): Promise<OfficerDecision[]>;
}

export type { ReviewStatus };
