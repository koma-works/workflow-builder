import "server-only";

import { eq } from "drizzle-orm";
import { start } from "workflow/api";
import { db } from "./db";
import { getWorkflowAccess } from "./db/groups";
import { validateWorkflowIntegrations } from "./db/integrations";
import { workflowExecutions, workflows } from "./db/schema";
import { READ_ONLY_MESSAGE } from "./groups-shared";
import { ProjectError } from "./projects/project-error";
import { markSingleNodeRun } from "./single-node-run";
import { upgradeNodes } from "./upgrade-nodes";
import {
  executeWorkflow,
  type WorkflowExecutionInput,
} from "./workflow-executor.workflow";
import type { WorkflowEdge, WorkflowNode } from "./workflow-store";

export type RunPlan = Pick<
  WorkflowExecutionInput,
  "nodes" | "edges" | "triggerInput" | "singleNode"
>;

/** The saved steps of a workflow that the user may run */
export async function getRunnableWorkflow(
  workflowId: string,
  userId: string
): Promise<Pick<RunPlan, "nodes" | "edges">> {
  const workflow = await db.query.workflows.findFirst({
    where: eq(workflows.id, workflowId),
  });
  if (!workflow) {
    throw new ProjectError("Workflow not found", 404);
  }
  const access = await getWorkflowAccess(workflow.id, userId);
  if (!access?.canEdit) {
    // Says why when they can view it
    throw new ProjectError(access ? READ_ONLY_MESSAGE : "Forbidden", 403);
  }
  return {
    nodes: upgradeNodes(workflow.nodes as WorkflowNode[]),
    edges: workflow.edges as WorkflowEdge[],
  };
}

/**
 * Starts a run for the user and returns its ID, without waiting for it to end.
 * Check with getRunnableWorkflow first that they may run the workflow.
 */
export async function startRun(
  workflowId: string,
  userId: string,
  plan: RunPlan
): Promise<string> {
  // Validate that the current user may use every integration in this run
  const validation = await validateWorkflowIntegrations(plan.nodes, userId);
  if (!validation.valid) {
    console.error(
      "[Workflow Execute] Invalid integration references:",
      validation.invalidIds
    );
    throw new ProjectError(
      "Workflow contains invalid integration references",
      403
    );
  }

  // Create execution record
  const [execution] = await db
    .insert(workflowExecutions)
    .values({
      workflowId,
      userId,
      status: "running",
      input: plan.singleNode
        ? markSingleNodeRun(plan.triggerInput ?? {}, plan.nodes[0])
        : plan.triggerInput,
    })
    .returning();

  try {
    // SECURITY: We pass only the workflowId as a reference
    // Steps will fetch credentials internally using fetchWorkflowCredentials(workflowId)
    // This prevents credentials from being logged in Vercel's observability
    await start(executeWorkflow, [
      { ...plan, executionId: execution.id, workflowId },
    ]);
    console.log("[Workflow Execute] Started execution:", execution.id);
  } catch (error) {
    console.error("[Workflow Execute] Could not start:", error);
    await db
      .update(workflowExecutions)
      .set({
        status: "error",
        error: error instanceof Error ? error.message : "Unknown error",
        completedAt: new Date(),
      })
      .where(eq(workflowExecutions.id, execution.id));
  }
  return execution.id;
}
