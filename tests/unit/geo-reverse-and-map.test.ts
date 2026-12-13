import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";

const mockRequireAuth = vi.fn();

vi.mock("@/lib/authorization", () => ({
  requireAuth: (...args: unknown[]) => mockRequireAuth(...args),
}));

describe("Geo Reverse Lookup & PostGIS Identification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("identifies Forest Division and District for Similipal coordinates and timestamps the lookup", async () => {
    const { reverseIdentifyLocation } = await import("@/lib/geo/postgis-bridge");
    const result = await reverseIdentifyLocation(21.75, 86.35);

    expect(result.latitude).toBe(21.75);
    expect(result.longitude).toBe(86.35);
    expect(result.forestDivision).toContain("Division");
    expect(result.district).toBeTruthy();
    expect(Date.parse(result.identifiedAtIso)).not.toBeNaN();
  });

  it("rejects unauthenticated requests to /api/v1/geo/reverse and returns 400 on invalid coordinates", async () => {
    mockRequireAuth.mockResolvedValueOnce({
      authorized: false as const,
      response: NextResponse.json({ success: false }, { status: 401 }),
    });

    const reverseRoute = await import("@/app/api/v1/geo/reverse/route");
    const unauthRes = await reverseRoute.POST(
      new Request("http://localhost/api/v1/geo/reverse", {
        method: "POST",
        body: JSON.stringify({ latitude: 20.84, longitude: 85.11 }),
      }),
    );
    expect(unauthRes.status).toBe(401);

    mockRequireAuth.mockResolvedValueOnce({
      authorized: true as const,
      user: {
        id: "citizen-1",
        name: "Citizen",
        email: "citizen@gajasentinel.test",
        role: "CITIZEN",
        isActive: true,
      },
    });

    const badRes = await reverseRoute.POST(
      new Request("http://localhost/api/v1/geo/reverse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ latitude: 999, longitude: 85.11 }),
      }),
    );
    expect(badRes.status).toBe(400);
  });
});
