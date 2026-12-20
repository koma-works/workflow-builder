import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireGroupAccess } from "@/lib/api/group-route-helpers";
import { db } from "@/lib/db";
import { canManageGroup, countOwners, getMembership } from "@/lib/db/groups";
import { groupMembers } from "@/lib/db/schema";
import type { GroupRole } from "@/lib/groups-shared";

type Context = { params: Promise<{ groupId: string; userId: string }> };

const ROLES: GroupRole[] = ["owner", "admin", "member"];

/**
 * PATCH /api/groups/[groupId]/members/[userId]
 * Change a member's role. Owners can set any role; admins can switch
 * non-owners between admin and member.
 */
export async function PATCH(request: Request, context: Context) {
  try {
    const { groupId, userId } = await context.params;
    const access = await requireGroupAccess(request, groupId, { manage: true });
    if (!access.ok) {
      return access.response;
    }

    const body = await request.json().catch(() => ({}));
    const role = body.role as GroupRole;
    if (!ROLES.includes(role)) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }

    const currentRole = await getMembership(groupId, userId);
    if (!currentRole) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const touchesOwner = role === "owner" || currentRole === "owner";
    if (touchesOwner && access.role !== "owner") {
      return NextResponse.json(
        { error: "Only owners can change owner roles" },
        { status: 403 }
      );
    }
    if (
      currentRole === "owner" &&
      role !== "owner" &&
      (await countOwners(groupId)) <= 1
    ) {
      return NextResponse.json(
        { error: "A group needs at least one owner" },
        { status: 400 }
      );
    }

    await db
      .update(groupMembers)
      .set({ role })
      .where(
        and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId))
      );
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to update member:", error);
    return NextResponse.json(
      { error: "Failed to update member" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/groups/[groupId]/members/[userId]
 * Remove a member, or leave the group when userId is yourself.
 */
export async function DELETE(request: Request, context: Context) {
  try {
    const { groupId, userId } = await context.params;
    const access = await requireGroupAccess(request, groupId);
    if (!access.ok) {
      return access.response;
    }

    const isSelf = userId === access.userId;
    const targetRole = await getMembership(groupId, userId);
    if (!targetRole) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    if (!isSelf) {
      if (!canManageGroup(access.role)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (targetRole === "owner" && access.role !== "owner") {
        return NextResponse.json(
          { error: "Only owners can remove owners" },
          { status: 403 }
        );
      }
    }

    if (targetRole === "owner" && (await countOwners(groupId)) <= 1) {
      return NextResponse.json(
        {
          error:
            "A group needs at least one owner. Make someone else owner first, or delete the group.",
        },
        { status: 400 }
      );
    }

    await db
      .delete(groupMembers)
      .where(
        and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId))
      );
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to remove member:", error);
    return NextResponse.json(
      { error: "Failed to remove member" },
      { status: 500 }
    );
  }
}
