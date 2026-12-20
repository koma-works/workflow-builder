import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { parseGroupIds } from "@/lib/api/share-route-helpers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  getAccessibleWorkflow,
  getWorkflowGroupIds,
  setWorkflowGroups,
} from "@/lib/db/groups";
import { workflows } from "@/lib/db/schema";

type Context = { params: Promise<{ workflowId: string }> };

/**
 * GET /api/workflows/[workflowId]/groups
 * Ids of the groups the workflow is shared with
 */
export async function GET(request: Request, context: Context) {
  const { workflowId } = await context.params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const accessible = await getAccessibleWorkflow(workflowId, session.user.id);
  if (!accessible) {
    return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
  }
  return NextResponse.json({
    groupIds: await getWorkflowGroupIds(workflowId),
  });
}

/**
 * PUT /api/workflows/[workflowId]/groups
 * Replace the groups the workflow is shared with: { groupIds: string[] }.
 * Owner only.
 */
export async function PUT(request: Request, context: Context) {
  try {
    const { workflowId } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const owned = await db.query.workflows.findFirst({
      where: and(
        eq(workflows.id, workflowId),
        eq(workflows.userId, session.user.id)
      ),
      columns: { id: true },
    });
    if (!owned) {
      return NextResponse.json(
        { error: "Workflow not found" },
        { status: 404 }
      );
    }

    const parsed = await parseGroupIds(request, session.user.id);
    if ("response" in parsed) {
      return parsed.response;
    }

    await setWorkflowGroups(workflowId, session.user.id, parsed.groupIds);
    return NextResponse.json({
      groupIds: await getWorkflowGroupIds(workflowId),
    });
  } catch (error) {
    console.error("Failed to share workflow:", error);
    return NextResponse.json(
      { error: "Failed to share workflow" },
      { status: 500 }
    );
  }
}
