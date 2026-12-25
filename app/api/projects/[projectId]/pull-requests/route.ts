import { requireProject, respond } from "@/lib/api/project-route-helpers";
import { listProjectRepositories } from "@/lib/db/projects";
import { listPullRequests } from "@/lib/projects/repositories";

/**
 * GET /api/projects/[projectId]/pull-requests?connection=&state=open|all
 * Pull requests of the linked repositories the user can read
 */
export function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond(async () => {
    const { scope, project } = await requireProject(request, context);
    const { searchParams } = new URL(request.url);
    const repositories = await listProjectRepositories(scope, project);
    return listPullRequests(
      repositories
        .filter(({ info }) => info.isReadable)
        .map(({ integrationId, info }) => ({
          integrationId,
          provider: info.provider,
          fullName: info.fullName,
        })),
      searchParams.get("state") === "all" ? "all" : "open"
    );
  });
}
