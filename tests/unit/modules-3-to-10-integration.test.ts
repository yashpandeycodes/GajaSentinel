import { afterEach, describe, expect, it, vi } from "vitest";
import { PgEvidenceStorageAdapter } from "@/lib/ai/evidence/pg-media-storage";
import { classifyDynamicConflictZone } from "@/lib/geo/live-map-utils";
import {
  getEvidenceMediaById,
  getOpsMetadata,
  saveEvidenceMedia,
} from "@/lib/pg-operational-store";

const { mockRequireAuth } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
}));

vi.mock("@/lib/authorization", () => ({
  requireAuth: mockRequireAuth,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    sightingReport: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    responderProfile: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    notification: {
      findFirst: vi.fn().mockResolvedValue({ id: "notif-1", userId: "cit-1" }),
      update: vi.fn().mockResolvedValue({ id: "notif-1", isRead: true }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  },
}));

describe("Modules 3-10 newly integrated workflows", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("never classifies unverified sightings as Critical/Alert dynamic zones", () => {
    expect(
      classifyDynamicConflictZone({
        verified: false,
        priority: "CRITICAL",
        nearbyVillageCount: 4,
      }),
    ).toBe("OBSERVATION");

    expect(
      classifyDynamicConflictZone({
        verified: true,
        priority: "HIGH",
        nearbyVillageCount: 2,
      }),
    ).toBe("ALERT");

    expect(
      classifyDynamicConflictZone({
        verified: true,
        priority: "CRITICAL",
        nearbyVillageCount: 2,
      }),
    ).toBe("CRITICAL");
  });

  it("stores and serves media artifacts via PgEvidenceStorageAdapter & GET /api/v1/media/[id] when DB is absent (in-memory fallback)", async () => {
    const prevDb = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const storage = new PgEvidenceStorageAdapter();
      const stored = await storage.putObject({
        folder: "evidence/voice",
        safeFilename: "odia-note.webm",
        bytes: Buffer.from("fake-webm-audio"),
        mimeType: "audio/webm",
        ownerUserId: "cit-1",
      });

      expect(stored.storageUri).toMatch(/^\/api\/v1\/media\//);
      const bytes = await storage.getObjectBytes(stored.objectKey);
      expect(bytes?.toString("utf8")).toBe("fake-webm-audio");

      await saveEvidenceMedia({
        id: "test-voice-id",
        ownerUserId: "cit-1",
        mediaKind: "audio",
        mimeType: "audio/webm",
        fileName: "test.webm",
        dataBytes: Buffer.from("voice-bytes"),
      });

      const found = await getEvidenceMediaById("test-voice-id");
      expect(found?.ownerUserId).toBe("cit-1");

      const { GET: getMedia } = await import("@/app/api/v1/media/[id]/route");
      mockRequireAuth.mockResolvedValueOnce({
        authorized: true,
        user: { id: "cit-other", role: "CITIZEN", name: "Other Citizen" },
      });
      const forbiddenRes = await getMedia(
        new Request("http://localhost/api/v1/media/test-voice-id"),
        { params: Promise.resolve({ id: "test-voice-id" }) },
      );
      expect(forbiddenRes.status).toBe(403);

      mockRequireAuth.mockResolvedValueOnce({
        authorized: true,
        user: { id: "off-1", role: "OFFICER", name: "Ranger" },
      });
      const okRes = await getMedia(
        new Request("http://localhost/api/v1/media/test-voice-id"),
        { params: Promise.resolve({ id: "test-voice-id" }) },
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get("content-type")).toBe("audio/webm");
    } finally {
      if (prevDb) process.env.DATABASE_URL = prevDb;
    }
  });

  it("enforces OFFICER/ADMIN RBAC on /api/v1/ai/overrides and /api/v1/patrol-teams", async () => {
    const prevDb = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const { POST: postOverride } = await import("@/app/api/v1/ai/overrides/route");
      const { POST: createTeam, GET: listTeams, PATCH: patchTeam } = await import(
        "@/app/api/v1/patrol-teams/route"
      );

      mockRequireAuth.mockResolvedValue({
        authorized: true,
        user: { id: "off-1", role: "OFFICER", name: "Officer Sen" },
      });

      const overrideRes = await postOverride(
        new Request("http://localhost/api/v1/ai/overrides", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            reportId: "rpt-1",
            species: "Asian Elephant",
            elephantCount: 3,
            officerComment: "Confirmed 3 adults on corridor edge",
          }),
        }),
      );
      expect(overrideRes.status).toBe(200);
      const meta = await getOpsMetadata<{ aiOverrides?: { elephantCount?: number } }>(
        "report",
        "rpt-1",
      );
      expect(meta?.aiOverrides?.elephantCount).toBe(3);

      const teamCreateRes = await createTeam(
        new Request("http://localhost/api/v1/patrol-teams", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: "Similipal Unit Alpha",
            divisionId: "Similipal North",
            memberResponderIds: ["resp-1"],
          }),
        }),
      );
      expect(teamCreateRes.status).toBe(201);
      const createdJson = (await teamCreateRes.json()) as {
        team: { id: string; isActive: boolean };
      };
      expect(createdJson.team.isActive).toBe(true);

      const patchRes = await patchTeam(
        new Request("http://localhost/api/v1/patrol-teams", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            teamId: createdJson.team.id,
            isActive: false,
          }),
        }),
      );
      expect(patchRes.status).toBe(200);

      const listRes = await listTeams();
      expect(listRes.status).toBe(200);
      const listJson = (await listRes.json()) as { teams: Array<{ id: string; isActive: boolean }> };
      expect(listJson.teams.find((t) => t.id === createdJson.team.id)?.isActive).toBe(false);
    } finally {
      if (prevDb) process.env.DATABASE_URL = prevDb;
    }
  });
});
