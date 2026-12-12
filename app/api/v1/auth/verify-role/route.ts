
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/authorization";

export async function GET() {
  const auth = await requireAuth(["OFFICER", "ADMIN"]);

  if (!auth.authorized) {
    return auth.response;
  }

  return NextResponse.json(
    {
      success: true,
      message: "Privileged access granted",
      user: auth.user,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
