import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { ProjectError } from "@/lib/projects/project-error";
import {
  getRunnableWorkflow,
  type RunPlan,
  startRun,
} from "@/lib/run-workflow";
import {
  fillEmptyRequiredFields,
  getNodeReferences,
} from "@/lib/single-node-run";
import type { WorkflowNode } from "@/lib/workflow-store";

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

    const workflow = await getRunnableWorkflow(workflowId, session.user.id);

    // Parse request body
    const parsedBody: unknown = await request.json().catch(() => ({}));
    const body = isRecord(parsedBody) ? parsedBody : {};

    let plan: RunPlan = {
      ...workflow,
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

    const executionId = await startRun(workflowId, session.user.id, plan);

    // Return immediately with the execution ID
    return NextResponse.json({ executionId, status: "running" });
  } catch (error) {
    if (error instanceof ProjectError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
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
