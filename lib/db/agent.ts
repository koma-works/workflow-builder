import "server-only";

import { and, asc, desc, eq, type SQL, sql } from "drizzle-orm";
import { runStatus } from "./approvals";
import { accessibleWorkflowCondition, workflowListCondition } from "./groups";
import { db } from "./index";
import { workflowExecutionLogs, workflowExecutions, workflows } from "./schema";

const runColumns = {
  id: workflowExecutions.id,
  workflowId: workflows.id,
  workflowName: workflows.name,
  workflowUpdatedAt: workflows.updatedAt,
  status: runStatus,
  error: workflowExecutions.error,
  startedAt: workflowExecutions.startedAt,
  completedAt: workflowExecutions.completedAt,
};

export type RunFilter = {
  workflowId?: string;
  status?: string;
  limit: number;
};

/** The newest runs of the workflows in the user's list */
export async function listAgentRuns(
  scope: { userId: string; activeGroupId: string | null },
  { workflowId, status, limit }: RunFilter
) {
  const conditions: (SQL | undefined)[] = [
    workflowListCondition(scope.userId, scope.activeGroupId),
    workflowId ? eq(workflows.id, workflowId) : undefined,
    status ? sql`${runStatus} = ${status}` : undefined,
  ];
  return await db
    .select(runColumns)
    .from(workflowExecutions)
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .where(and(...conditions))
    .orderBy(desc(workflowExecutions.startedAt))
    .limit(limit);
}

/** One run with its steps, or null when the user can't see it */
export async function getAgentRun(userId: string, runId: string) {
  const [run] = await db
    .select({ ...runColumns, input: workflowExecutions.input })
    .from(workflowExecutions)
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .where(
      and(eq(workflowExecutions.id, runId), accessibleWorkflowCondition(userId))
    )
    .limit(1);
  if (!run) {
    return null;
  }
  const steps = await db
    .select({
      name: workflowExecutionLogs.nodeName,
      type: workflowExecutionLogs.nodeType,
      status: workflowExecutionLogs.status,
      output: workflowExecutionLogs.output,
      error: workflowExecutionLogs.error,
    })
    .from(workflowExecutionLogs)
    .where(eq(workflowExecutionLogs.executionId, runId))
    .orderBy(asc(workflowExecutionLogs.startedAt));
  return { ...run, steps };
}
