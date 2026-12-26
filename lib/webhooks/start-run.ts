import "server-only";

import { eq } from "drizzle-orm";
import { start } from "workflow/api";
import { db } from "@/lib/db";
import { validateWorkflowIntegrations } from "@/lib/db/integrations";
import { type Workflow, workflowExecutions } from "@/lib/db/schema";
import { upgradeNodes } from "@/lib/upgrade-nodes";
import { getErrorMessage } from "@/lib/utils";
import { executeWorkflow } from "@/lib/workflow-executor.workflow";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";
import { WebhookError } from "./webhook-error";

/**
 * Starts a workflow for its owner, and returns the execution ID without
 * waiting for the workflow to end. The caller checks who may start it.
 */
export async function startWebhookRun(
  workflow: Workflow,
  input: Record<string, unknown>
): Promise<string> {
  const nodes = workflow.nodes as WorkflowNode[];

  // The owner must be able to use every connection in the workflow
  const validation = await validateWorkflowIntegrations(nodes, workflow.userId);
  if (!validation.valid) {
    console.error(
      "[Webhook] Invalid integration references:",
      validation.invalidIds
    );
    throw new WebhookError(
      "Workflow contains invalid integration references",
      403
    );
  }

  const [execution] = await db
    .insert(workflowExecutions)
    .values({
      workflowId: workflow.id,
      userId: workflow.userId,
      status: "running",
      input,
    })
    .returning();

  try {
    await start(executeWorkflow, [
      {
        nodes: upgradeNodes(nodes),
        edges: workflow.edges as WorkflowEdge[],
        triggerInput: input,
        executionId: execution.id,
        workflowId: workflow.id,
      },
    ]);
  } catch (error) {
    console.error("[Webhook] Could not start execution:", error);
    await db
      .update(workflowExecutions)
      .set({
        status: "error",
        error: getErrorMessage(error),
        completedAt: new Date(),
      })
      .where(eq(workflowExecutions.id, execution.id));
  }
  return execution.id;
}
