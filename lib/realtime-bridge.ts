import crypto from "node:crypto";

export type BridgeEventType =
  | "sighting:created"
  | "incident:created"
  | "incident:verified"
  | "incident:updated"
  | "assignment:created"
  | "assignment:updated"
  | "ai:plan:generated"
  | "ai:plan:revised"
  | "alert:published";

const DEFAULT_DIVISION_ID = "Odisha Forest Division";

function getRealtimeBaseUrl(): string {
  return (
    process.env.REALTIME_INTERNAL_URL?.trim() ||
    process.env.NEXT_PUBLIC_REALTIME_URL?.trim() ||
    "http://localhost:4000"
  ).replace(/\/+$/, "");
}

function getInternalSecret(): string | null {
  return (
    process.env.AUTH_JWT_SECRET?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    null
  );
}

/**
 * Best-effort non-blocking bridge from Member 2 Next.js API mutations to
 * Member 3's Socket.IO broadcaster (`POST /internal/events/publish`).
 */
export async function publishRealtimeDomainEvent(params: {
  eventName: BridgeEventType;
  divisionId?: string;
  actorUserId?: string;
  payload: Record<string, unknown>;
}): Promise<void> {
  const secret = getInternalSecret();
  if (!secret) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);

  try {
    await fetch(`${getRealtimeBaseUrl()}/internal/events/publish`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-internal-secret": secret,
      },
      body: JSON.stringify({
        eventName: params.eventName,
        divisionId: params.divisionId || DEFAULT_DIVISION_ID,
        actorUserId: params.actorUserId,
        payload: {
          eventId: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          divisionId: params.divisionId || DEFAULT_DIVISION_ID,
          ...params.payload,
        },
      }),
      signal: controller.signal,
    });
  } catch {
    // Member 3 real-time server may be offline in isolated Next.js tests; ignore cleanly.
  } finally {
    clearTimeout(timer);
  }
}
