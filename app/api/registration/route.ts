import { NextResponse } from "next/server";
import { countUsers } from "@/lib/db/groups";

export const dynamic = "force-dynamic";

/**
 * GET /api/registration
 * Whether sign up is open without an invite. Only true before the first
 * account exists, so the instance can be bootstrapped.
 */
export async function GET() {
  try {
    return NextResponse.json({ open: (await countUsers()) === 0 });
  } catch (error) {
    console.error("Failed to read registration status:", error);
    return NextResponse.json({ open: false });
  }
}
