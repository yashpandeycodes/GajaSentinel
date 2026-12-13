import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/authorization";
import { reverseIdentifyLocation } from "@/lib/geo/postgis-bridge";

const reverseSchema = z
  .object({
    latitude: z.coerce.number().finite().min(-90).max(90),
    longitude: z.coerce.number().finite().min(-180).max(180),
  })
  .strict();

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (!auth.authorized) {
    return auth.response;
  }

  const url = new URL(request.url);
  const parsed = reverseSchema.safeParse({
    latitude: url.searchParams.get("latitude"),
    longitude: url.searchParams.get("longitude"),
  });

  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: "Valid WGS84 latitude and longitude are required." },
      { status: 400 },
    );
  }

  const result = await reverseIdentifyLocation(
    parsed.data.latitude,
    parsed.data.longitude,
  );

  return NextResponse.json(
    { success: true, ...result },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireAuth();
  if (!auth.authorized) {
    return auth.response;
  }

  const body = await request.json().catch(() => null);
  const parsed = reverseSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: "Valid WGS84 latitude and longitude are required." },
      { status: 400 },
    );
  }

  const result = await reverseIdentifyLocation(
    parsed.data.latitude,
    parsed.data.longitude,
  );

  return NextResponse.json(
    { success: true, ...result },
    { headers: { "Cache-Control": "no-store" } },
  );
}
