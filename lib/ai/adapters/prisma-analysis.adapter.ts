import type { Prisma } from "@/generated/prisma/client";

async function getPrisma() {
  const mod = await import("@/lib/prisma");
  return mod.prisma;
}
import type {
  AIAnalysisRecord,
  AIAnalysisRecordInput,
  AIAnalysisStorePort,
} from "../ports/ai-store.port";

/**
 * Prisma-backed store for `AIAnalysis` records ONLY.
 * Never mutates `SightingReport`, `Incident`, `Assignment`, or `Notification`.
 * Every saved record strictly preserves `requiresHumanVerification: true`.
 */
export class PrismaAIAnalysisAdapter implements AIAnalysisStorePort {
  async saveAnalysis(input: AIAnalysisRecordInput): Promise<AIAnalysisRecord> {
    if (input.requiresHumanVerification !== true) {
      throw new Error(
        "Operational safety violation: AIAnalysis must keep requiresHumanVerification=true.",
      );
    }

    const prisma = await getPrisma();
    const created = await prisma.aIAnalysis.create({
      data: {
        reportId: input.reportId,
        modelName: input.modelName,
        status: input.status,
        elephantDetected: input.elephantDetected ?? null,
        elephantCount: input.elephantCount ?? null,
        confidence: input.confidence ?? null,
        riskLevel: input.riskLevel ?? null,
        summary: input.summary ?? null,
        observations:
          (input.observations as Prisma.InputJsonValue | undefined) ?? undefined,
        rawResponse:
          (input.rawResponse as Prisma.InputJsonValue | undefined) ?? undefined,
        errorMessage: input.errorMessage ?? null,
        requiresHumanVerification: true,
        completedAt: input.completedAt ?? null,
      },
    });

    return {
      id: created.id,
      reportId: created.reportId,
      modelName: created.modelName ?? input.modelName,
      status: created.status,
      elephantDetected: created.elephantDetected,
      elephantCount: created.elephantCount,
      confidence: created.confidence,
      riskLevel: created.riskLevel,
      summary: created.summary,
      observations: (created.observations as Record<string, unknown> | unknown[] | null) ?? null,
      rawResponse: (created.rawResponse as Record<string, unknown> | null) ?? null,
      errorMessage: created.errorMessage,
      requiresHumanVerification: true,
      createdAt: created.createdAt,
      completedAt: created.completedAt,
    };
  }

  async listByReportId(reportId: string): Promise<AIAnalysisRecord[]> {
    const prisma = await getPrisma();
    const rows = await prisma.aIAnalysis.findMany({
      where: { reportId },
      orderBy: { createdAt: "desc" },
    });

    return rows.map((row) => ({
      id: row.id,
      reportId: row.reportId,
      modelName: row.modelName ?? "unknown",
      status: row.status,
      elephantDetected: row.elephantDetected,
      elephantCount: row.elephantCount,
      confidence: row.confidence,
      riskLevel: row.riskLevel,
      summary: row.summary,
      observations: (row.observations as Record<string, unknown> | unknown[] | null) ?? null,
      rawResponse: (row.rawResponse as Record<string, unknown> | null) ?? null,
      errorMessage: row.errorMessage,
      requiresHumanVerification: true,
      createdAt: row.createdAt,
      completedAt: row.completedAt,
    }));
  }
}

