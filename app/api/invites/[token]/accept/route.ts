import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { acceptInvite, INVITE_COOKIE_NAME } from "@/lib/db/groups";

/**
 * POST /api/invites/[token]/accept
 * Add the signed-in user to the group behind the invite. Existing users use
 * this to join another group; it's a no-op when they're already a member.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { token } = await context.params;
    const result = await acceptInvite(token, session.user.id);
    if (!result) {
      return NextResponse.json(
        { error: "This invite link is invalid or has been revoked" },
        { status: 404 }
      );
    }

    const response = NextResponse.json({
      groupId: result.group.id,
      groupName: result.group.name,
      alreadyMember: !result.joined,
    });
    response.cookies.delete(INVITE_COOKIE_NAME);
    return response;
  } catch (error) {
    console.error("Failed to accept invite:", error);
    return NextResponse.json(
      { error: "Failed to accept invite" },
      { status: 500 }
    );
  }
}
