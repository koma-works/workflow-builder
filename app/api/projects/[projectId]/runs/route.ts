import { requireProject, respond } from "@/lib/api/project-route-helpers";
import { listCustomTicketIds } from "@/lib/db/custom-projects";
import { listCustomTicketRuns, listTicketRuns } from "@/lib/db/projects";

/**
 * GET /api/projects/[projectId]/runs?connection=
 * The newest workflow run of each ticket. Doesn't call Jira, so it can be
 * polled.
 */
export function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond(async () => {
    const { scope, project, customProject } = await requireProject(
      request,
      context
    );
    return customProject
      ? listCustomTicketRuns(
          scope.userId,
          await listCustomTicketIds(customProject.id)
        )
      : listTicketRuns(scope.userId, project);
  });
}
