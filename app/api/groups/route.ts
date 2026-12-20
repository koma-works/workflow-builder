import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createGroup, listGroupsForUser } from "@/lib/db/groups";
import { type GroupSummary, groupLogoUrl } from "@/lib/groups-shared";

/**
 * GET /api/groups
 * List the groups the current user belongs to
 */
export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rows = await listGroupsForUser(session.user.id);
    const response: GroupSummary[] = rows.map((g) => ({
      id: g.id,
      name: g.name,
      role: g.role,
      logoUrl: g.hasLogo ? groupLogoUrl(g.id, g.updatedAt) : null,
      memberCount: g.memberCount,
      createdAt: g.createdAt.toISOString(),
      updatedAt: g.updatedAt.toISOString(),
    }));
    return NextResponse.json(response);
  } catch (error) {
    console.error("Failed to list groups:", error);
    return NextResponse.json(
      { error: "Failed to list groups" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/groups
 * Create a group. The creator becomes its owner.
 */
export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 100) {
      return NextResponse.json(
        { error: "Name is required (max 100 characters)" },
        { status: 400 }
      );
    }

    const group = await createGroup(name, session.user.id);
    const response: GroupSummary = {
      id: group.id,
      name: group.name,
      role: "owner",
      logoUrl: null,
      memberCount: 1,
      createdAt: group.createdAt.toISOString(),
      updatedAt: group.updatedAt.toISOString(),
    };
    return NextResponse.json(response);
  } catch (error) {
    console.error("Failed to create group:", error);
    return NextResponse.json(
      { error: "Failed to create group" },
      { status: 500 }
    );
  }
}
