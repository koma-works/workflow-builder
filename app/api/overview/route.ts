import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getOverview } from "@/lib/db/overview";
import type { Overview } from "@/lib/overview-shared";

/**
 * GET /api/overview
 * Workflows of the active group with their run status, and the user's groups.
 * The overview page polls this.
 */
export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const overview: Overview = await getOverview(session.user.id);
    return NextResponse.json(overview);
  } catch (error) {
    console.error("Failed to load overview:", error);
    return NextResponse.json(
      { error: "Failed to load overview" },
      { status: 500 }
    );
  }
}
