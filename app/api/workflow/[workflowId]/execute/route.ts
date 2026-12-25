import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { start } from "workflow/api";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getWorkflowAccess } from "@/lib/db/groups";
import { validateWorkflowIntegrations } from "@/lib/db/integrations";
import { workflowExecutions, workflows } from "@/lib/db/schema";
import {
  fillEmptyRequiredFields,
  getNodeReferences,
  markSingleNodeRun,
} from "@/lib/single-node-run";
import { upgradeNodes } from "@/lib/upgrade-nodes";
import {
  executeWorkflow,
  type WorkflowExecutionInput,
} from "@/lib/workflow-executor.workflow";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";

type RunPlan = Pick<
  WorkflowExecutionInput,
  "nodes" | "edges" | "triggerInput" | "singleNode"
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toStringValues(value: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(isRecord(value) ? value : {}).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string"
    )
  );
}

/**
 * Plan a run of one step: only that step, no edges, and the entered values in
 * place of the output of earlier steps
 */
function planSingleNodeRun(
  nodes: WorkflowNode[],
  body: Record<string, unknown>
): { plan: RunPlan } | { error: string; status: number } {
  const node = nodes.find((n) => n.id === body.nodeId);
  if (!node || node.data.type === "add") {
    return { error: "Step not found in the saved workflow", status: 404 };
  }

  const referenceValues = toStringValues(body.referenceValues);
  const missing = getNodeReferences(node, nodes).filter(
    ({ reference }) => referenceValues[reference] === undefined
  );
  if (missing.length > 0) {
    return {
      error: `No value given for ${missing.map(({ label }) => label).join(", ")}`,
      status: 400,
    };
  }

  return {
    plan: {
      nodes: [fillEmptyRequiredFields(node, toStringValues(body.fieldValues))],
      edges: [],
      triggerInput: isRecord(body.input) ? body.input : {},
      singleNode: { referenceValues },
    },
  };
}

async function executeWorkflowBackground(
  executionId: string,
  workflowId: string,
  plan: RunPlan
) {
  try {
    console.log("[Workflow Execute] Starting execution:", executionId);

    // SECURITY: We pass only the workflowId as a reference
    // Steps will fetch credentials internally using fetchWorkflowCredentials(workflowId)
    // This prevents credentials from being logged in Vercel's observability
    console.log("[Workflow Execute] Calling executeWorkflow with:", {
      nodeCount: plan.nodes.length,
      edgeCount: plan.edges.length,
      hasExecutionId: !!executionId,
      workflowId,
    });

    // Use start() from workflow/api to properly execute the workflow
    start(executeWorkflow, [
      {
        ...plan,
        executionId,
        workflowId, // Pass workflow ID so steps can fetch credentials
      },
    ]);

    console.log("[Workflow Execute] Workflow started successfully");
  } catch (error) {
    console.error("[Workflow Execute] Error during execution:", error);
    console.error(
      "[Workflow Execute] Error stack:",
      error instanceof Error ? error.stack : "N/A"
    );

    // Update execution record with error
    await db
      .update(workflowExecutions)
      .set({
        status: "error",
        error: error instanceof Error ? error.message : "Unknown error",
        completedAt: new Date(),
      })
      .where(eq(workflowExecutions.id, executionId));
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;

    // Get session
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get workflow and verify ownership
    const workflow = await db.query.workflows.findFirst({
      where: eq(workflows.id, workflowId),
    });

    if (!workflow) {
      return NextResponse.json(
        { error: "Workflow not found" },
        { status: 404 }
      );
    }

    // Owner or a member of a group the workflow is shared with
    if (!(await getWorkflowAccess(workflow, session.user.id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Parse request body
    const parsedBody: unknown = await request.json().catch(() => ({}));
    const body = isRecord(parsedBody) ? parsedBody : {};

    let plan: RunPlan = {
      nodes: upgradeNodes(workflow.nodes as WorkflowNode[]),
      edges: workflow.edges as WorkflowEdge[],
      triggerInput: isRecord(body.input) ? body.input : {},
    };
    // A nodeId, even an invalid one, must never start the full workflow
    if ("nodeId" in body) {
      const result = planSingleNodeRun(plan.nodes, body);
      if ("error" in result) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status }
        );
      }
      plan = result.plan;
    }

    // Validate that the current user may use every integration in this run
    const validation = await validateWorkflowIntegrations(
      plan.nodes,
      session.user.id
    );
    if (!validation.valid) {
      console.error(
        "[Workflow Execute] Invalid integration references:",
        validation.invalidIds
      );
      return NextResponse.json(
        { error: "Workflow contains invalid integration references" },
        { status: 403 }
      );
    }

    // Create execution record
    const [execution] = await db
      .insert(workflowExecutions)
      .values({
        workflowId,
        userId: session.user.id,
        status: "running",
        input: plan.singleNode
          ? markSingleNodeRun(plan.triggerInput ?? {}, plan.nodes[0])
          : plan.triggerInput,
      })
      .returning();

    console.log("[API] Created execution:", execution.id);

    // Execute the workflow in the background (don't await)
    executeWorkflowBackground(execution.id, workflowId, plan);

    // Return immediately with the execution ID
    return NextResponse.json({
      executionId: execution.id,
      status: "running",
    });
  } catch (error) {
    console.error("Failed to start workflow execution:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to execute workflow",
      },
      { status: 500 }
    );
  }
}
