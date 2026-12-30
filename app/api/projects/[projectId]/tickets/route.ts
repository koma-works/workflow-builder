import { readTicketInput } from "@/lib/api/custom-ticket-input";
import {
  requireEditableProject,
  requireProject,
  respond,
} from "@/lib/api/project-route-helpers";
import {
  createCustomTicket,
  searchCustomTickets,
} from "@/lib/db/custom-projects";
import { searchTickets } from "@/lib/projects/jira";
import { ProjectError } from "@/lib/projects/project-error";
import type { ProjectTickets } from "@/lib/projects-shared";

const MAX_CUSTOM_TICKETS = 50;

/**
 * GET /api/projects/[projectId]/tickets?connection=&search=&includeDone=
 * Tickets of the project, last updated first
 */
export function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond<ProjectTickets>(async () => {
    const { connectionId, project, customProject } = await requireProject(
      request,
      context
    );
    const { searchParams } = new URL(request.url);
    if (customProject) {
      const tickets = await searchCustomTickets(customProject, {
        search: searchParams.get("search") ?? "",
        includeDone: searchParams.get("includeDone") === "true",
        limit: MAX_CUSTOM_TICKETS + 1,
      });
      return {
        tickets: tickets.slice(0, MAX_CUSTOM_TICKETS),
        hasMore: tickets.length > MAX_CUSTOM_TICKETS,
      };
    }
    return searchTickets(connectionId, project.projectKey, {
      statuses: searchParams.get("statuses")?.split(",") || null,
      assignee: searchParams.get("assignee") || null,
      search: searchParams.get("search") ?? "",
      includeDone: searchParams.get("includeDone") === "true",
    });
  });
}

/**
 * POST /api/projects/[projectId]/tickets?connection=custom
 * Add a ticket to a custom project: { title, description, status }
 */
export function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond(async () => {
    const project = await requireEditableProject(request, context);
    const {
      title,
      description = "",
      status = "To Do",
    } = await readTicketInput(request);
    if (!title) {
      throw new ProjectError("The ticket needs a title", 400);
    }
    return createCustomTicket(project, { title, description, status });
  });
}
