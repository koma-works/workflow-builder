import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { appOrigin, requireGroupAccess } from "@/lib/api/group-route-helpers";
import { db } from "@/lib/db";
import {
  canManageGroup,
  getGroupById,
  listGroupMembers,
} from "@/lib/db/groups";
import { groups } from "@/lib/db/schema";
import {
  type GroupDetails,
  groupLogoUrl,
  inviteUrlFor,
} from "@/lib/groups-shared";

type Context = { params: Promise<{ groupId: string }> };

/**
 * GET /api/groups/[groupId]
 * Group details and members. Owners and admins also get the invite link.
 */
export async function GET(request: Request, context: Context) {
  try {
    const { groupId } = await context.params;
    const access = await requireGroupAccess(request, groupId);
    if (!access.ok) {
      return access.response;
    }

    const group = await getGroupById(groupId);
    if (!group) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }
    const members = await listGroupMembers(groupId);

    const response: GroupDetails = {
      id: group.id,
      name: group.name,
      role: access.role,
      logoUrl: group.logoData ? groupLogoUrl(group.id, group.updatedAt) : null,
      memberCount: members.length,
      createdAt: group.createdAt.toISOString(),
      updatedAt: group.updatedAt.toISOString(),
      members: members.map((m) => ({
        ...m,
        joinedAt: m.joinedAt.toISOString(),
      })),
      inviteUrl: canManageGroup(access.role)
        ? inviteUrlFor(appOrigin(request), group.inviteToken)
        : undefined,
    };
    return NextResponse.json(response);
  } catch (error) {
    console.error("Failed to get group:", error);
    return NextResponse.json({ error: "Failed to get group" }, { status: 500 });
  }
}

/**
 * PATCH /api/groups/[groupId]
 * Rename a group (owners and admins)
 */
export async function PATCH(request: Request, context: Context) {
  try {
    const { groupId } = await context.params;
    const access = await requireGroupAccess(request, groupId, { manage: true });
    if (!access.ok) {
      return access.response;
    }

    const body = await request.json().catch(() => ({}));
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 100) {
      return NextResponse.json(
        { error: "Name is required (max 100 characters)" },
        { status: 400 }
      );
    }

    await db
      .update(groups)
      .set({ name, updatedAt: new Date() })
      .where(eq(groups.id, groupId));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to update group:", error);
    return NextResponse.json(
      { error: "Failed to update group" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/groups/[groupId]
 * Delete a group (owners only). Memberships and shares are removed with it;
 * the shared workflows and connections stay with their owners.
 */
export async function DELETE(request: Request, context: Context) {
  try {
    const { groupId } = await context.params;
    const access = await requireGroupAccess(request, groupId, {
      ownerOnly: true,
    });
    if (!access.ok) {
      return access.response;
    }

    await db.delete(groups).where(eq(groups.id, groupId));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete group:", error);
    return NextResponse.json(
      { error: "Failed to delete group" },
      { status: 500 }
    );
  }
}
