import "server-only";

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { canManageGroup, getGroupById, getMembership } from "@/lib/db/groups";
import type { GroupRole } from "@/lib/groups-shared";

export function appOrigin(request: Request): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BETTER_AUTH_URL ||
    new URL(request.url).origin
  );
}

type GroupAccessResult =
  | { ok: true; userId: string; role: GroupRole; groupId: string }
  | { ok: false; response: NextResponse };

/**
 * Resolve the session and the user's role in a group.
 * With `manage: true`, only owners and admins pass.
 */
export async function requireGroupAccess(
  request: Request,
  groupId: string,
  options: { manage?: boolean; ownerOnly?: boolean } = {}
): Promise<GroupAccessResult> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const [group, role] = await Promise.all([
    getGroupById(groupId),
    getMembership(groupId, session.user.id),
  ]);

  if (!(group && role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Group not found" },
        { status: 404 }
      ),
    };
  }

  if (
    (options.ownerOnly && role !== "owner") ||
    (options.manage && !canManageGroup(role))
  ) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  return { ok: true, userId: session.user.id, role, groupId };
}
