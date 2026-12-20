import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getMembership, setActiveGroup } from "@/lib/db/groups";

/**
 * PUT /api/groups/active
 * Switch the group the user is working in: { groupId: string }.
 * New workflows go into the active group and the workflow list is scoped to it.
 */
export async function PUT(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const groupId = typeof body.groupId === "string" ? body.groupId : "";
    if (!(groupId && (await getMembership(groupId, session.user.id)))) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    await setActiveGroup(session.user.id, groupId);
    return NextResponse.json({ activeGroupId: groupId });
  } catch (error) {
    console.error("Failed to switch group:", error);
    return NextResponse.json(
      { error: "Failed to switch group" },
      { status: 500 }
    );
  }
}
