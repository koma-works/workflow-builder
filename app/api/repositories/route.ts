import { requireProjectScope, respond } from "@/lib/api/project-route-helpers";
import { listRepositoryConnections } from "@/lib/db/projects";
import { ProjectError } from "@/lib/projects/project-error";
import { searchRepositories } from "@/lib/projects/repositories";

/**
 * GET /api/repositories?integrationId=&search=
 * Repositories a Bitbucket or GitHub connection can read
 */
export function GET(request: Request) {
  return respond(async () => {
    const scope = await requireProjectScope(request);
    const { searchParams } = new URL(request.url);
    const connections = await listRepositoryConnections(scope);
    const connection = connections.find(
      ({ id }) => id === searchParams.get("integrationId")
    );
    if (!connection) {
      throw new ProjectError("Connection not found", 404);
    }
    return searchRepositories(
      connection.provider,
      connection.id,
      searchParams.get("search")?.trim() ?? ""
    );
  });
}
