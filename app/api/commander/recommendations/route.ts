import { connection, NextResponse, type NextRequest } from "next/server";
import { getCommanderRuntime } from "../../../../lib/commander/server";

export async function GET(request: NextRequest) {
  await connection();

  const recommendationId =
    request.nextUrl.searchParams.get("recommendationId")?.trim() || undefined;
  const incidentId =
    request.nextUrl.searchParams.get("incidentId")?.trim() || undefined;

  if (!recommendationId && !incidentId) {
    return NextResponse.json(
      {
        error: {
          code: "MISSING_QUERY_PARAMETER",
          message:
            "Provide either a recommendationId or incidentId query parameter.",
        },
      },
      { status: 400 },
    );
  }

  try {
    const { recommendationStore } = getCommanderRuntime();

    if (recommendationId) {
      const recommendation =
        await recommendationStore.getRecommendationById(recommendationId);

      if (!recommendation) {
        return NextResponse.json(
          {
            error: {
              code: "RECOMMENDATION_NOT_FOUND",
              message: `Recommendation "${recommendationId}" was not found.`,
            },
          },
          { status: 404 },
        );
      }

      return NextResponse.json({ recommendation }, { status: 200 });
    }

    const recommendations =
      await recommendationStore.listRecommendationsByIncident(incidentId!);

    return NextResponse.json(
      {
        incidentId,
        recommendations,
        count: recommendations.length,
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "STORE_READ_FAILED",
          message: "Failed to retrieve recommendations.",
        },
      },
      { status: 500 },
    );
  }
}
