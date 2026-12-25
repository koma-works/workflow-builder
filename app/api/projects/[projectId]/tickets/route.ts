import { requireProject, respond } from "@/lib/api/project-route-helpers";
import { searchTickets } from "@/lib/projects/jira";

/**
 * GET /api/projects/[projectId]/tickets?connection=&search=&includeDone=
 * Tickets of the project, last updated first
 */
export function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond(async () => {
    const { connectionId, project } = await requireProject(request, context);
    const { searchParams } = new URL(request.url);
    return searchTickets(connectionId, project.projectKey, {
      statuses: searchParams.get("statuses")?.split(",") || null,
      assignee: searchParams.get("assignee") || null,
      search: searchParams.get("search") ?? "",
      includeDone: searchParams.get("includeDone") === "true",
    });
  });
}
