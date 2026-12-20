import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { parseGroupIds } from "@/lib/api/share-route-helpers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getIntegrationGroupIds, setIntegrationGroups } from "@/lib/db/groups";
import { integrations } from "@/lib/db/schema";

type Context = { params: Promise<{ integrationId: string }> };

async function findOwnedIntegration(integrationId: string, userId: string) {
  const [row] = await db
    .select({ id: integrations.id })
    .from(integrations)
    .where(
      and(
        eq(integrations.id, integrationId),
        eq(integrations.userId, userId),
        // Group-owned connections already belong to a group
        isNull(integrations.groupId)
      )
    )
    .limit(1);
  return row ?? null;
}

/**
 * GET /api/integrations/[integrationId]/groups
 * Ids of the groups the connection is shared with. Owner only.
 */
export async function GET(request: Request, context: Context) {
  const { integrationId } = await context.params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await findOwnedIntegration(integrationId, session.user.id))) {
    return NextResponse.json(
      { error: "Integration not found" },
      { status: 404 }
    );
  }
  return NextResponse.json({
    groupIds: await getIntegrationGroupIds(integrationId),
  });
}

/**
 * PUT /api/integrations/[integrationId]/groups
 * Replace the groups the connection is shared with: { groupIds: string[] }.
 * Members of those groups can use the connection in workflows, but can't see
 * or edit its credentials. Owner only.
 */
export async function PUT(request: Request, context: Context) {
  try {
    const { integrationId } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await findOwnedIntegration(integrationId, session.user.id))) {
      return NextResponse.json(
        { error: "Integration not found" },
        { status: 404 }
      );
    }

    const parsed = await parseGroupIds(request, session.user.id);
    if ("response" in parsed) {
      return parsed.response;
    }

    await setIntegrationGroups(integrationId, session.user.id, parsed.groupIds);
    return NextResponse.json({
      groupIds: await getIntegrationGroupIds(integrationId),
    });
  } catch (error) {
    console.error("Failed to share connection:", error);
    return NextResponse.json(
      { error: "Failed to share connection" },
      { status: 500 }
    );
  }
}
