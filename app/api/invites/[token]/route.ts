import { count, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getGroupByInviteToken, INVITE_COOKIE_NAME } from "@/lib/db/groups";
import { groupMembers } from "@/lib/db/schema";
import { groupLogoUrl, type InviteInfo } from "@/lib/groups-shared";

type Context = { params: Promise<{ token: string }> };

const INVITE_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

/**
 * GET /api/invites/[token]
 * Public info about the group behind an invite link
 */
export async function GET(_request: Request, context: Context) {
  const { token } = await context.params;
  const group = await getGroupByInviteToken(token);
  if (!group) {
    return NextResponse.json(
      { error: "This invite link is invalid or has been revoked" },
      { status: 404 }
    );
  }

  const [row] = await db
    .select({ value: count() })
    .from(groupMembers)
    .where(eq(groupMembers.groupId, group.id));

  const response: InviteInfo = {
    groupName: group.name,
    logoUrl: group.logoData ? groupLogoUrl(group.id, group.updatedAt) : null,
    memberCount: row?.value ?? 0,
  };
  return NextResponse.json(response);
}

/**
 * POST /api/invites/[token]
 * Remember the invite in an httpOnly cookie so the sign up (email or OAuth)
 * that follows is allowed and joins the group.
 */
export async function POST(_request: Request, context: Context) {
  const { token } = await context.params;
  const group = await getGroupByInviteToken(token);
  if (!group) {
    return NextResponse.json(
      { error: "This invite link is invalid or has been revoked" },
      { status: 404 }
    );
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(INVITE_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: INVITE_COOKIE_MAX_AGE,
  });
  return response;
}
