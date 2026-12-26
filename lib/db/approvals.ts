import "server-only";

import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import {
  APPROVAL_NODE_TYPE,
  type Approval,
  type ApprovalItem,
  type ApprovalOutcome,
  type ApprovalStatus,
} from "../approval-shared";
import { db } from "./index";
import {
  type Workflow,
  workflowExecutionLogs,
  workflowExecutions,
  workflows,
} from "./schema";

// A gate is a row in the execution logs. Its input holds the items and its
// output holds the answer.
type LogRow = typeof workflowExecutionLogs.$inferSelect;

function toApproval(log: LogRow): Approval {
  return {
    id: log.id,
    executionId: log.executionId,
    status: log.status as ApprovalStatus,
    items: (log.input as { items: ApprovalItem[] }).items,
    outcome: log.output as ApprovalOutcome | null,
    startedAt: log.startedAt.toISOString(),
  };
}

/**
 * Status of a run for the screens: "waiting" when it is paused for approval.
 * The stored status stays "running" for as long as the run hasn't ended.
 * The ID names its table, because Drizzle leaves that out of a simple select.
 */
export const runStatus = sql<
  (typeof workflowExecutions.$inferSelect)["status"] | "waiting"
>`case when ${workflowExecutions.status} = 'running' and exists (
  select 1 from ${workflowExecutionLogs}
  where ${workflowExecutionLogs.executionId} = ${workflowExecutions}.${sql.identifier("id")}
    and ${workflowExecutionLogs.status} = 'waiting'
) then 'waiting' else ${workflowExecutions.status} end`;

export async function createApproval(approval: {
  id: string;
  executionId: string;
  items: ApprovalItem[];
}): Promise<void> {
  await db
    .insert(workflowExecutionLogs)
    .values({
      id: approval.id,
      executionId: approval.executionId,
      nodeId: `${APPROVAL_NODE_TYPE}:${approval.items[0].id}`,
      nodeName: "Approval",
      nodeType: APPROVAL_NODE_TYPE,
      status: "waiting",
      input: { items: approval.items },
    })
    // The step that calls this can be retried
    .onConflictDoNothing();
}

/**
 * The open gates of a workflow's active runs, newest first. The included gate
 * is returned in any status, to show how it ended.
 */
export async function listOpenApprovals(
  workflowId: string,
  includedId: string | null
): Promise<Approval[]> {
  const rows = await db
    .select({ log: workflowExecutionLogs })
    .from(workflowExecutionLogs)
    .innerJoin(
      workflowExecutions,
      eq(workflowExecutions.id, workflowExecutionLogs.executionId)
    )
    .where(
      and(
        eq(workflowExecutions.workflowId, workflowId),
        eq(workflowExecutionLogs.nodeType, APPROVAL_NODE_TYPE),
        or(
          and(
            eq(workflowExecutions.status, "running"),
            inArray(workflowExecutionLogs.status, ["waiting", "running"])
          ),
          includedId ? eq(workflowExecutionLogs.id, includedId) : undefined
        )
      )
    )
    .orderBy(desc(workflowExecutionLogs.startedAt));
  return rows.map(({ log }) => toApproval(log));
}

export async function getApproval(
  id: string
): Promise<{ approval: Approval; workflow: Workflow } | null> {
  const [row] = await db
    .select({ log: workflowExecutionLogs, workflow: workflows })
    .from(workflowExecutionLogs)
    .innerJoin(
      workflowExecutions,
      eq(workflowExecutions.id, workflowExecutionLogs.executionId)
    )
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .where(
      and(
        eq(workflowExecutionLogs.id, id),
        eq(workflowExecutionLogs.nodeType, APPROVAL_NODE_TYPE)
      )
    );
  return row ? { approval: toApproval(row.log), workflow: row.workflow } : null;
}

/**
 * Stores the answer. Returns false when someone else was first, so a gate can
 * only be answered once. A declined gate is done right away.
 */
export async function answerApproval(
  approval: Approval,
  outcome: ApprovalOutcome
): Promise<boolean> {
  const isDeclined = outcome.approvedIds.length === 0;
  const rows = await db
    .update(workflowExecutionLogs)
    .set({
      status: isDeclined ? "success" : "running",
      output: outcome,
      ...(isDeclined && getCompletion(approval.startedAt)),
    })
    .where(
      and(
        eq(workflowExecutionLogs.id, approval.id),
        eq(workflowExecutionLogs.status, "waiting")
      )
    )
    .returning({ id: workflowExecutionLogs.id });
  return rows.length > 0;
}

/** Lets the gate be answered again after the run could not be resumed */
export async function reopenApproval(id: string): Promise<void> {
  await db
    .update(workflowExecutionLogs)
    .set({ status: "waiting", output: null, completedAt: null, duration: null })
    .where(eq(workflowExecutionLogs.id, id));
}

/** Records how the approved steps ended */
export async function completeApproval(
  id: string,
  failedIds: string[]
): Promise<void> {
  const found = await getApproval(id);
  if (!found?.approval.outcome) {
    return;
  }
  await db
    .update(workflowExecutionLogs)
    .set({
      status: "success",
      output: { ...found.approval.outcome, failedIds },
      ...getCompletion(found.approval.startedAt),
    })
    .where(eq(workflowExecutionLogs.id, id));
}

function getCompletion(startedAt: string) {
  const completedAt = new Date();
  return {
    completedAt,
    duration: String(completedAt.getTime() - Date.parse(startedAt)),
  };
}
