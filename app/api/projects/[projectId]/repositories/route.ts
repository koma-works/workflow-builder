import { requireProject, respond } from "@/lib/api/project-route-helpers";
import { linkRepository, listRepositoryConnections } from "@/lib/db/projects";
import { ProjectError } from "@/lib/projects/project-error";
import { isRepositoryName, readRepository } from "@/lib/projects/repositories";

/**
 * POST /api/projects/[projectId]/repositories?connection=
 * Link a repository: { integrationId, fullName }. It must be readable with
 * that connection.
 */
export function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond(async () => {
    const { scope, project } = await requireProject(request, context);
    const body = await request.json().catch(() => ({}));
    const fullName =
      typeof body?.fullName === "string" ? body.fullName.trim() : "";
    if (!isRepositoryName(fullName)) {
      throw new ProjectError("Enter the repository as owner/name", 400);
    }
    const connections = await listRepositoryConnections(scope);
    const connection = connections.find(({ id }) => id === body.integrationId);
    if (!connection) {
      throw new ProjectError("Connection not found", 404);
    }

    const { provider } = connection;
    const repository = await readRepository(provider, connection.id, fullName);
    const linked = await linkRepository(scope, project, {
      provider,
      integrationId: connection.id,
      ...repository,
    });
    if (!linked) {
      throw new ProjectError("This repository is already linked", 409);
    }
    return linked;
  });
}
