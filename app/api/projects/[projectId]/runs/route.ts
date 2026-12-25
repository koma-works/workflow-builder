import { requireProject, respond } from "@/lib/api/project-route-helpers";
import { listTicketRuns } from "@/lib/db/projects";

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
    const { scope, project } = await requireProject(request, context);
    return listTicketRuns(scope.userId, project);
  });
}
