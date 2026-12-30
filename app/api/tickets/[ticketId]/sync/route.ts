import { requireProjectScope, respond } from "@/lib/api/project-route-helpers";
import { syncJiraTicket } from "@/lib/projects/sync-ticket";

/**
 * POST /api/tickets/[ticketId]/sync
 * Update a saved Jira ticket with what Jira has now. Everyone who sees the
 * ticket may do it. isRemoved is true when the connection can't open the
 * ticket anymore.
 */
export function POST(
  request: Request,
  context: { params: Promise<{ ticketId: string }> }
) {
  return respond(async () => {
    const scope = await requireProjectScope(request);
    const { ticketId } = await context.params;
    return { isRemoved: !(await syncJiraTicket(scope, ticketId)) };
  });
}
