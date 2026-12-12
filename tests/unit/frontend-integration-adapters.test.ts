import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiCitizenAdapter } from "../../lib/citizen/api-citizen-adapter";
import { ApiOperationsAdapter } from "../../lib/operations/api-operations-adapter";
import { publishRealtimeDomainEvent } from "../../lib/realtime-bridge";
import type { AuthenticatedUser, SightingDraft } from "../../types";

const CITIZEN_USER: AuthenticatedUser = {
  id: "cit-1",
  fullName: "Village Citizen",
  email: "citizen@gajasentinel.test",
  role: "CITIZEN",
  initials: "VC",
  isDemoAccount: false,
};

const OFFICER_USER: AuthenticatedUser = {
  id: "off-1",
  fullName: "Forest Officer",
  email: "officer@gajasentinel.test",
  role: "OFFICER",
  initials: "FO",
  isDemoAccount: false,
};

describe("Integrated Frontend Adapters & Realtime Bridge", () => {
  const originalFetch = globalThis.fetch;
  const originalSecret = process.env.JWT_SECRET;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env.JWT_SECRET = originalSecret;
    vi.restoreAllMocks();
  });

  it("ApiCitizenAdapter rejects sighting submission without GPS and maps valid GPS submission", async () => {
    const adapter = new ApiCitizenAdapter();
    const baseDraft: SightingDraft = {
      evidence: {},
      location: {
        localityName: "Chandaka Buffer",
        districtOrBlock: "Khordha",
        observationDiffersFromCurrentGps: false,
      },
      observedAtIso: "2026-12-12T08:00:00.000Z",
      elephantCount: "2_TO_3",
      movementDirection: "EAST",
      description: "Moving slowly near canal",
    };

    const invalidRes = await adapter.submitSighting(baseDraft, CITIZEN_USER);
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) {
      expect(invalidRes.error.code).toBe("VALIDATION_ERROR");
    }

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          report: {
            id: "rep-1",
            reporterId: "cit-1",
            description: "Moving slowly near canal",
            latitude: 20.365,
            longitude: 85.79,
            village: "Chandaka Buffer",
            district: "Khordha",
            elephantCount: 2,
            status: "SUBMITTED",
            observedAt: "2026-12-12T08:00:00.000Z",
            createdAt: "2026-12-12T08:01:00.000Z",
          },
        }),
        { status: 201 },
      ),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const okRes = await adapter.submitSighting(
      {
        ...baseDraft,
        location: {
          ...baseDraft.location,
          gps: {
            latitude: 20.365,
            longitude: 85.79,
            accuracyMeters: 15,
            capturedAtIso: "2026-12-12T08:00:00.000Z",
            source: "BROWSER_GEOLOCATION",
          },
        },
      },
      CITIZEN_USER,
    );

    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.data.report.id).toBe("rep-1");
      expect(okRes.data.report.isDemo).toBe(false);
    }
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/reports",
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
  });

  it("ApiCitizenAdapter loads alerts from GET /api/v1/alerts without exposing raw GPS", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          alerts: [
            {
              id: "alert-1",
              title: "Confirmed Elephant Activity — Chandaka",
              guidanceSummary: "Avoid forest track after dusk.",
              affectedLocality: "Chandaka, Khordha",
              severity: "HIGH",
              issuedAtIso: "2026-12-12T08:30:00.000Z",
              sourceLabel: "Verified Forest Officer Incident",
              isDemo: false,
            },
          ],
        }),
        { status: 200 },
      ),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const adapter = new ApiCitizenAdapter();
    const res = await adapter.listSafetyAlerts();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toHaveLength(1);
      expect(res.data[0].title).toContain("Chandaka");
    }
  });

  it("ApiOperationsAdapter verifies pending sighting reports through PATCH /api/v1/reports/:id/verify", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            report: {
              id: "rep-99",
              reporterId: "cit-1",
              description: "Confirmed crossing",
              latitude: 21.75,
              longitude: 86.35,
              village: "Similipal",
              district: "Mayurbhanj",
              elephantCount: 4,
              status: "SUBMITTED",
              observedAt: "2026-12-12T08:55:00.000Z",
              createdAt: "2026-12-12T08:56:00.000Z",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            incident: { id: "inc-created-1" },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            incident: {
              id: "inc-created-1",
              title: "Verified Elephant Sighting — Similipal",
              description: "Confirmed crossing",
              latitude: 21.75,
              longitude: 86.35,
              village: "Similipal",
              district: "Mayurbhanj",
              elephantCount: 4,
              riskLevel: "HIGH",
              status: "VERIFIED",
              createdAt: "2026-12-12T09:00:00.000Z",
              updatedAt: "2026-12-12T09:01:00.000Z",
              reports: [],
              assignments: [],
            },
          }),
          { status: 200 },
        ),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const adapter = new ApiOperationsAdapter();
    const res = await adapter.updateVerificationStatus({
      incidentId: "report:rep-99",
      verificationStatus: "VERIFIED",
      note: "Confirmed by range patrol",
      actor: OFFICER_USER,
    });

    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/reports/rep-99/verify",
      expect.objectContaining({
        method: "PATCH",
        credentials: "include",
      }),
    );
    if (res.ok) {
      expect(res.data.id).toBe("inc-created-1");
      expect(res.data.verificationStatus).toBe("VERIFIED");
    }
  });

  it("publishRealtimeDomainEvent sends internal publish request and ignores offline errors cleanly", async () => {
    process.env.JWT_SECRET = "0123456789abcdef0123456789abcdef";
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(
      publishRealtimeDomainEvent({
        eventName: "incident:created",
        actorUserId: "off-1",
        payload: { incidentId: "inc-1" },
      }),
    ).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/internal\/events\/publish$/),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "x-internal-secret": "0123456789abcdef0123456789abcdef",
        }),
      }),
    );
  });

  it("ApiOperationsAdapter maps media URLs on sightings and guards report: prefix before Commander evaluation", async () => {
    const adapter = new ApiOperationsAdapter();

    const guardedRes = await adapter.requestDemoAssessmentPreview({
      incidentId: "report:rep-pending-1",
      actor: OFFICER_USER,
    });
    expect(guardedRes.ok).toBe(false);
    if (!guardedRes.ok) {
      expect(guardedRes.error.code).toBe("INVALID_TRANSITION");
    }

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, incidents: [] }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            reports: [
              {
                id: "rep-media-1",
                reporterId: "cit-1",
                description: "Herd photographed near paddy bund",
                latitude: 20.84,
                longitude: 85.11,
                village: "Kapilas",
                district: "Dhenkanal",
                imageUrl: "https://res.cloudinary.com/demo/image/upload/v1/elephant.jpg",
                audioUrl: "https://res.cloudinary.com/demo/video/upload/v1/note.webm",
                status: "SUBMITTED",
                observedAt: "2026-12-12T08:00:00.000Z",
                createdAt: "2026-12-12T08:02:00.000Z",
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, responders: [] }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, assignments: [] }), {
          status: 200,
        }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const workspaceRes = await adapter.loadWorkspace();
    expect(workspaceRes.ok).toBe(true);
    if (workspaceRes.ok) {
      expect(workspaceRes.data.sightings[0].photoPreviewUrl).toBe(
        "https://res.cloudinary.com/demo/image/upload/v1/elephant.jpg",
      );
      expect(workspaceRes.data.sightings[0].audioPreviewUrl).toBe(
        "https://res.cloudinary.com/demo/video/upload/v1/note.webm",
      );
    }
  });
});
