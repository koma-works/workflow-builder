import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { appOrigin, requireGroupAccess } from "@/lib/api/group-route-helpers";
import { db } from "@/lib/db";
import { generateInviteToken } from "@/lib/db/groups";
import { groups } from "@/lib/db/schema";
import { inviteUrlFor } from "@/lib/groups-shared";

/**
 * POST /api/groups/[groupId]/invite
 * Rotate the group's invite token. The old invite link stops working.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  try {
    const { groupId } = await context.params;
    const access = await requireGroupAccess(request, groupId, { manage: true });
    if (!access.ok) {
      return access.response;
    }

    const inviteToken = generateInviteToken();
    await db
      .update(groups)
      .set({ inviteToken, updatedAt: new Date() })
      .where(eq(groups.id, groupId));

    return NextResponse.json({
      inviteUrl: inviteUrlFor(appOrigin(request), inviteToken),
    });
  } catch (error) {
    console.error("Failed to rotate invite link:", error);
    return NextResponse.json(
      { error: "Failed to rotate invite link" },
      { status: 500 }
    );
  }
}
