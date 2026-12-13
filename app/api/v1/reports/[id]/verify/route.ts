
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/authorization";
import {
  mergeOpsMetadata,
  recordGovernanceAudit,
} from "@/lib/pg-operational-store";
import { publishRealtimeDomainEvent } from "@/lib/realtime-bridge";
import {
  reportIdSchema,
  verifyReportSchema,
} from "@/lib/validators/report.validator";

class VerificationConflict extends Error {}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // Only officers and administrators can verify reports.
    const auth = await requireAuth([
      "OFFICER",
      "ADMIN",
    ]);

    if (!auth.authorized) {
      return auth.response;
    }

    const { id } = await context.params;

    if (!reportIdSchema.safeParse(id).success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid report ID",
        },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);

    const result = verifyReportSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid verification data",
          errors: result.error.flatten(),
        },
        { status: 400 }
      );
    }

    const input = result.data;

    const report = await prisma.sightingReport.findUnique({
      where: { id },
    });

    if (!report) {
      return NextResponse.json(
        {
          success: false,
          message: "Report not found",
        },
        { status: 404 }
      );
    }

    // Only submitted or pending reports can be reviewed.
    const allowedStatuses = [
      "SUBMITTED",
      "PENDING_VERIFICATION",
    ];

    if (
      !allowedStatuses.includes(report.status) ||
      report.incidentId
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Report cannot be reviewed in its current state",
        },
        { status: 409 }
      );
    }

    // Handle intermediate review holds ("UNDER_REVIEW", "MORE_INFO_REQUIRED", "UNABLE_TO_VERIFY")
    if (input.decision === "REVIEW") {
      const targetReportStatus =
        input.reviewStatus === "UNABLE_TO_VERIFY"
          ? "PENDING_VERIFICATION"
          : "PENDING_VERIFICATION";

      const updatedReport = await prisma.sightingReport.update({
        where: { id },
        data: { status: targetReportStatus },
      });

      await mergeOpsMetadata({
        entityKind: "report",
        entityId: id,
        patch: {
          officerReviewStatus: input.reviewStatus,
          ...(input.note ? { verificationNote: input.note } : {}),
          reviewedBy: auth.user.id,
          reviewedAtIso: new Date().toISOString(),
        },
        updatedBy: auth.user.id,
      }).catch(() => {});

      await recordGovernanceAudit({
        category: "VERIFICATION",
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: `REPORT_${input.reviewStatus}`,
        targetId: id,
        details: { note: input.note ?? null },
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        message: `Report marked as ${input.reviewStatus}`,
        report: updatedReport,
        incident: null,
      });
    }

    const outcome = await prisma.$transaction(async (tx) => {

      // Atomically claim the report for this decision.
      const claimed = await tx.sightingReport.updateMany({
        where: {
          id,
          status: {
            in: [
              "SUBMITTED",
              "PENDING_VERIFICATION",
            ],
          },
          incidentId: null,
        },
        data: {
          status:
            input.decision === "VERIFY"
              ? "VERIFIED"
              : "REJECTED",
        },
      });

      if (claimed.count !== 1) {
        throw new VerificationConflict(
          "Report has already been reviewed or changed"
        );
      }

      // Reject the report without creating an incident.
      if (input.decision === "REJECT") {
        const updatedReport =
          await tx.sightingReport.findUniqueOrThrow({
            where: { id },
          });

        return {
          report: updatedReport,
          incident: null,
        };
      }

      // Read the claimed report inside the transaction.
      const currentReport =
        await tx.sightingReport.findUniqueOrThrow({
          where: { id },
        });

      // Create an incident after human verification.
      const incident = await tx.incident.create({
        data: {
          title: input.title,
          description: currentReport.description,
          latitude: currentReport.latitude,
          longitude: currentReport.longitude,
          village: currentReport.village,
          district: currentReport.district,
          elephantCount: currentReport.elephantCount,
          riskLevel: input.riskLevel,
          status: "VERIFIED",
          verifiedById: auth.user.id,
          verifiedAt: new Date(),
        },
      });

      // Link the report to the newly created incident.
      const updatedReport = await tx.sightingReport.update({
        where: { id },
        data: {
          incidentId: incident.id,
        },
      });

      return {
        report: updatedReport,
        incident,
      };
    });

    if (input.note || input.decision === "VERIFY" || input.decision === "REJECT") {
      const noteValue = input.note ?? undefined;
      await mergeOpsMetadata({
        entityKind: "report",
        entityId: id,
        patch: {
          officerReviewStatus: input.decision === "VERIFY" ? "VERIFIED" : "REJECTED",
          ...(noteValue ? { verificationNote: noteValue } : {}),
          reviewedBy: auth.user.id,
          reviewedAtIso: new Date().toISOString(),
        },
        updatedBy: auth.user.id,
      }).catch(() => {});

      if (outcome.incident && noteValue) {
        await mergeOpsMetadata({
          entityKind: "incident",
          entityId: outcome.incident.id,
          patch: { verificationNote: noteValue },
          updatedBy: auth.user.id,
        }).catch(() => {});
      }

      await recordGovernanceAudit({
        category: "VERIFICATION",
        actorUserId: auth.user.id,
        actorName: auth.user.name,
        action: input.decision === "VERIFY" ? "REPORT_VERIFIED" : "REPORT_REJECTED",
        targetId: outcome.incident?.id ?? id,
        details: { reportId: id, note: noteValue ?? null },
      }).catch(() => {});
    }

    if (outcome.incident) {
      void publishRealtimeDomainEvent({
        eventName: "incident:verified",
        actorUserId: auth.user.id,
        payload: {
          incidentId: outcome.incident.id,
          status: "verified",
          verificationStatus: "verified",
          severity:
            outcome.incident.riskLevel === "CRITICAL"
              ? "critical"
              : outcome.incident.riskLevel === "HIGH"
                ? "high"
                : outcome.incident.riskLevel === "LOW"
                  ? "low"
                  : "medium",
          location: {
            latitude: outcome.incident.latitude,
            longitude: outcome.incident.longitude,
            isApproximate: false,
          },
          ...(outcome.incident.village
            ? { nearbyVillageNames: [outcome.incident.village] }
            : {}),
        },
      });
    }

    return NextResponse.json({
      success: true,
      message:
        input.decision === "VERIFY"
          ? "Report verified and incident created"
          : "Report rejected successfully",
      ...outcome,
    });

  } catch (error) {

    if (error instanceof VerificationConflict) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: 409 }
      );
    }

    console.error("[VERIFY REPORT ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}
