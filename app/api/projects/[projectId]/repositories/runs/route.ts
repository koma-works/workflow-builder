import { requireProject, respond } from "@/lib/api/project-route-helpers";
import { listProjectRepositories, listRepositoryRuns } from "@/lib/db/projects";

/**
 * GET /api/projects/[projectId]/repositories/runs?connection=
 * The newest initialization of each linked repository. Doesn't call Jira, so
 * it can be polled.
 */
export function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond(async () => {
    const { scope, project } = await requireProject(request, context);
    const repositories = await listProjectRepositories(scope, project);
    return listRepositoryRuns(
      scope.userId,
      repositories.map(({ info }) => info.url)
    );
  });
}
