import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { workflows } from "@/lib/db/schema";
import { hasWebhookTrigger } from "@/lib/ticket-launch";
import { canStartWorkflow, findApiKey } from "@/lib/webhooks/api-key";
import { startWebhookRun } from "@/lib/webhooks/start-run";
import { WebhookError } from "@/lib/webhooks/webhook-error";
import type { WorkflowNode } from "@/lib/workflow-store";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;

    // Get workflow
    const workflow = await db.query.workflows.findFirst({
      where: eq(workflows.id, workflowId),
    });

    if (!workflow) {
      return NextResponse.json(
        { error: "Workflow not found" },
        { status: 404, headers: corsHeaders }
      );
    }

    // Validate API key - the owner's personal key or a key of a group the
    // workflow is shared with
    const apiKey = await findApiKey(request);
    if (!(await canStartWorkflow(apiKey, workflow))) {
      return NextResponse.json(
        { error: "You do not have permission to run this workflow" },
        { status: 403, headers: corsHeaders }
      );
    }

    // Verify this is a webhook-triggered workflow
    if (!hasWebhookTrigger(workflow.nodes as WorkflowNode[])) {
      return NextResponse.json(
        { error: "This workflow is not configured for webhook triggers" },
        { status: 400, headers: corsHeaders }
      );
    }

    const body = await request.json().catch(() => ({}));
    const executionId = await startWebhookRun(workflow, body);

    // Return immediately with the execution ID
    return NextResponse.json(
      { executionId, status: "running" },
      { headers: corsHeaders }
    );
  } catch (error) {
    if (error instanceof WebhookError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: corsHeaders }
      );
    }
    console.error("[Webhook] Failed to start workflow execution:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to execute workflow",
      },
      { status: 500, headers: corsHeaders }
    );
  }
}
