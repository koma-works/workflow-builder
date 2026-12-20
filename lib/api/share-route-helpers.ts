import "server-only";

import { NextResponse } from "next/server";
import { userBelongsToAllGroups } from "@/lib/db/groups";

/**
 * Parse and check `{ groupIds: string[] }` from a share request. Users can
 * only share with groups they belong to.
 */
export async function parseGroupIds(
  request: Request,
  userId: string
): Promise<{ groupIds: string[] } | { response: NextResponse }> {
  const body = await request.json().catch(() => ({}));
  const raw: unknown = body.groupIds;
  if (!(Array.isArray(raw) && raw.every((id) => typeof id === "string"))) {
    return {
      response: NextResponse.json(
        { error: "groupIds must be an array of group ids" },
        { status: 400 }
      ),
    };
  }
  const groupIds = [...new Set(raw as string[])];
  if (!(await userBelongsToAllGroups(userId, groupIds))) {
    return {
      response: NextResponse.json(
        { error: "You can only share with groups you belong to" },
        { status: 403 }
      ),
    };
  }
  return { groupIds };
}
