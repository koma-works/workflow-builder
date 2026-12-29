import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { APPROVAL_NODE_TYPE, type ApprovalItem } from "@/lib/approval-shared";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getWorkflowAccess } from "@/lib/db/groups";
import { workflowExecutionLogs, workflowExecutions } from "@/lib/db/schema";

type NodeStatus = {
  nodeId: string;
  status: "idle" | "waiting" | "pending" | "running" | "success" | "error";
};

/** An approval gate gives its status to the steps that it asks about */
function getApprovalStatuses(
  log: typeof workflowExecutionLogs.$inferSelect
): NodeStatus[] {
  const { items } = log.input as { items: ApprovalItem[] };
  return items.map(({ id }) => ({
    nodeId: id,
    status: log.status === "waiting" ? "waiting" : "idle",
  }));
}

export async function GET(
  request: Request,
  context: { params: Promise<{ executionId: string }> }
) {
  try {
    const { executionId } = await context.params;
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get the execution and verify ownership
    const execution = await db.query.workflowExecutions.findFirst({
      where: eq(workflowExecutions.id, executionId),
      with: {
        workflow: true,
      },
    });

    if (!execution) {
      return NextResponse.json(
        { error: "Execution not found" },
        { status: 404 }
      );
    }

    // Verify the workflow belongs to the user
    if (!(await getWorkflowAccess(execution.workflow.id, session.user.id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Get logs for all nodes
    const logs = await db.query.workflowExecutionLogs.findMany({
      where: eq(workflowExecutionLogs.executionId, executionId),
    });

    // Map logs to node statuses
    // (those of approval gates come first, so the steps' own status wins)
    const isApproval = (log: (typeof logs)[number]) =>
      log.nodeType === APPROVAL_NODE_TYPE;
    const nodeStatuses: NodeStatus[] = [
      ...logs.filter(isApproval).flatMap(getApprovalStatuses),
      ...logs
        .filter((log) => !isApproval(log))
        .map((log) => ({ nodeId: log.nodeId, status: log.status })),
    ];

    return NextResponse.json({
      status: execution.status,
      startedAt: execution.startedAt.toISOString(),
      completedAt: execution.completedAt?.toISOString() ?? null,
      error: execution.error,
      nodeStatuses,
    });
  } catch (error) {
    console.error("Failed to get execution status:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to get execution status",
      },
      { status: 500 }
    );
  }
}
