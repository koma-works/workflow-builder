import { readTicketInput } from "@/lib/api/custom-ticket-input";
import {
  requireEditor,
  requireProjectScope,
  respond,
} from "@/lib/api/project-route-helpers";
import {
  deleteCustomTicket,
  getCustomTicket,
  updateCustomTicket,
} from "@/lib/db/custom-projects";
import { listCustomTicketRuns } from "@/lib/db/projects";
import { ProjectError } from "@/lib/projects/project-error";
import type { CustomTicketDetails } from "@/lib/projects-shared";

type RouteContext = { params: Promise<{ ticketId: string }> };

async function requireTicket(request: Request, context: RouteContext) {
  const scope = await requireProjectScope(request);
  const { ticketId } = await context.params;
  const ticket = await getCustomTicket(scope, ticketId);
  if (!ticket) {
    throw new ProjectError("Ticket not found", 404);
  }
  return { scope, ticket };
}

/** GET /api/tickets/[ticketId]: a custom ticket with its comments and run */
export function GET(request: Request, context: RouteContext) {
  return respond<CustomTicketDetails>(async () => {
    const { scope, ticket } = await requireTicket(request, context);
    const [run = null] = await listCustomTicketRuns(scope.userId, [ticket.id]);
    return { ...ticket, run };
  });
}

/** PATCH /api/tickets/[ticketId]: any of { title, description, status } */
export function PATCH(request: Request, context: RouteContext) {
  return respond(async () => {
    const { scope, ticket } = await requireTicket(request, context);
    await requireEditor(scope);
    await updateCustomTicket(ticket.id, await readTicketInput(request));
    return { success: true };
  });
}

export function DELETE(request: Request, context: RouteContext) {
  return respond(async () => {
    const { scope, ticket } = await requireTicket(request, context);
    await requireEditor(scope);
    await deleteCustomTicket(ticket.id);
    return { success: true };
  });
}
