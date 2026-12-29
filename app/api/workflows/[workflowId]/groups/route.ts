import { NextResponse } from "next/server";
import { parseGroupIds } from "@/lib/api/share-route-helpers";
import { auth } from "@/lib/auth";
import {
  getAccessibleWorkflow,
  getWorkflowAccess,
  getWorkflowGroupIds,
  setWorkflowGroups,
  userManagesAllGroups,
} from "@/lib/db/groups";
import { READ_ONLY_MESSAGE } from "@/lib/groups-shared";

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
 * Only its creator, and only with groups they own or administer.
 */
export async function PUT(request: Request, context: Context) {
  try {
    const { workflowId } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const access = await getWorkflowAccess(workflowId, session.user.id);
    if (!access?.isOwner) {
      return NextResponse.json(
        { error: "Workflow not found" },
        { status: 404 }
      );
    }

    // Otherwise a member could take the workflow out of the group to change it
    if (!access.canEdit) {
      return NextResponse.json({ error: READ_ONLY_MESSAGE }, { status: 403 });
    }

    const parsed = await parseGroupIds(request, session.user.id);
    if ("response" in parsed) {
      return parsed.response;
    }
    if (!(await userManagesAllGroups(session.user.id, parsed.groupIds))) {
      return NextResponse.json(
        { error: "You can only share with groups you own or administer" },
        { status: 403 }
      );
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
