import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { validateVideoFile } from "@/lib/citizen/validation";

const mockRequireAuth = vi.fn();

vi.mock("@/lib/authorization", () => ({
  requireAuth: (...args: unknown[]) => mockRequireAuth(...args),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    responderProfile: {
      create: vi.fn(),
      update: vi.fn(),
    },
    assignment: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    notification: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      count: vi.fn(),
    },
    sightingReport: {
      findUnique: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    incident: {
      count: vi.fn(),
      update: vi.fn(),
    },
    aIAnalysis: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

describe("4-Role RBAC & Admin Governance APIs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks non-ADMIN roles on /api/v1/admin/users POST/PATCH, /overview, /areas, and /settings", async () => {
    mockRequireAuth.mockImplementation(async (roles?: string[]) => {
      if (roles && !roles.includes("OFFICER")) {
        return {
          authorized: false as const,
          response: NextResponse.json(
            { success: false, message: "Forbidden" },
            { status: 403 },
          ),
        };
      }
      return {
        authorized: true as const,
        user: {
          id: "officer-1",
          name: "Officer",
          email: "officer@gajasentinel.test",
          role: "OFFICER",
          isActive: true,
        },
      };
    });

    const usersRoute = await import("@/app/api/v1/admin/users/route");
    const overviewRoute = await import("@/app/api/v1/admin/overview/route");
    const areasRoute = await import("@/app/api/v1/admin/areas/route");
    const settingsRoute = await import("@/app/api/v1/admin/settings/route");

    const postUserRes = await usersRoute.POST(
      new Request("http://localhost/api/v1/admin/users", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );
    expect(postUserRes.status).toBe(403);

    const patchUserRes = await usersRoute.PATCH(
      new Request("http://localhost/api/v1/admin/users", {
        method: "PATCH",
        body: JSON.stringify({}),
      }),
    );
    expect(patchUserRes.status).toBe(403);

    const overviewRes = await overviewRoute.GET();
    expect(overviewRes.status).toBe(403);

    const postAreaRes = await areasRoute.POST(
      new Request("http://localhost/api/v1/admin/areas", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );
    expect(postAreaRes.status).toBe(403);

    const putSettingsRes = await settingsRoute.PUT(
      new Request("http://localhost/api/v1/admin/settings", {
        method: "PUT",
        body: JSON.stringify({}),
      }),
    );
    expect(putSettingsRes.status).toBe(403);
  });

  it("prevents Super Admin from demoting or suspending themselves", async () => {
    const adminId = "11111111-1111-4111-8111-111111111111";
    mockRequireAuth.mockResolvedValue({
      authorized: true as const,
      user: {
        id: adminId,
        name: "Super Admin",
        email: "admin@gajasentinel.test",
        role: "ADMIN",
        isActive: true,
      },
    });

    const usersRoute = await import("@/app/api/v1/admin/users/route");
    const res = await usersRoute.PATCH(
      new Request("http://localhost/api/v1/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: adminId, isActive: false }),
      }),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { message?: string };
    expect(body.message).toMatch(/cannot suspend/i);
  });

  it("validates citizen sighting video uploads cleanly", () => {
    const validMp4 = new File([new Uint8Array([1, 2, 3])], "herd.mp4", {
      type: "video/mp4",
    });
    expect(validateVideoFile(validMp4)).toBeNull();

    const invalidExe = new File([new Uint8Array([1, 2, 3])], "bad.exe", {
      type: "application/x-msdownload",
    });
    expect(validateVideoFile(invalidExe)).toMatch(/Unsupported video type/i);
  });

  it("records citizen alert receipt confirmation for authenticated users", async () => {
    mockRequireAuth.mockResolvedValue({
      authorized: true as const,
      user: {
        id: "citizen-1",
        name: "Citizen",
        email: "citizen@gajasentinel.test",
        role: "CITIZEN",
        isActive: true,
      },
    });

    const { prisma } = await import("@/lib/prisma");
    vi.mocked(prisma.notification.findMany).mockResolvedValue([]);
    vi.mocked(prisma.notification.create).mockResolvedValue({
      id: "notif-1",
    } as never);

    const ackRoute = await import("@/app/api/v1/alerts/acknowledge/route");
    const res = await ackRoute.POST(
      new Request("http://localhost/api/v1/alerts/acknowledge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ alertId: "alert-123" }),
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      acknowledgedByUser: boolean;
    };
    expect(body.success).toBe(true);
    expect(body.acknowledgedByUser).toBe(true);
  });

  it("forbids a responder from uploading field observations to another responder's assignment", async () => {
    mockRequireAuth.mockResolvedValue({
      authorized: true as const,
      user: {
        id: "responder-other",
        name: "Other Responder",
        email: "other@gajasentinel.test",
        role: "RESPONDER",
        isActive: true,
      },
    });

    const { prisma } = await import("@/lib/prisma");
    vi.mocked(prisma.assignment.findUnique).mockResolvedValue({
      id: "assign-1",
      incidentId: "inc-1",
      assignedById: "officer-1",
      responderId: "resp-profile-owner",
      responder: { id: "resp-profile-owner", userId: "responder-owner", division: "Similipal" },
      incident: { id: "inc-1", title: "Herd near Salbari" },
    } as never);

    const obsRoute = await import("@/app/api/v1/assignments/[id]/observations/route");
    const res = await obsRoute.POST(
      new Request("http://localhost/api/v1/assignments/assign-1/observations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ observationNote: "Herd moving east" }),
      }),
      { params: Promise.resolve({ id: "assign-1" }) },
    );

    expect(res.status).toBe(403);
  });
});
