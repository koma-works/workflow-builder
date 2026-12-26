import { NextResponse } from "next/server";
import { findApiKey } from "@/lib/webhooks/api-key";
import { handleJiraTicketChange } from "@/lib/webhooks/jira-tickets";
import { WebhookError } from "@/lib/webhooks/webhook-error";

/**
 * POST /api/webhooks/jira-tickets
 * One address for all groups, called when a Jira ticket was created or
 * changed: { ticket_id, ticket_url }, with an API key.
 */
export async function POST(request: Request) {
  try {
    const apiKey = await findApiKey(request);
    const body = await request.json().catch(() => null);
    const started = await handleJiraTicketChange(apiKey, body);
    return NextResponse.json({ started });
  } catch (error) {
    if (error instanceof WebhookError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("[Jira webhook] Failed:", error);
    return NextResponse.json(
      { error: "Something went wrong" },
      { status: 500 }
    );
  }
}
