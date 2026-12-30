import { parseName } from "@/lib/api/custom-ticket-input";
import {
  requireEditableProject,
  requireProject,
  respond,
} from "@/lib/api/project-route-helpers";
import {
  deleteCustomProject,
  renameCustomProject,
  toProject,
} from "@/lib/db/custom-projects";
import {
  listProjectRepositories,
  listRepositoryConnections,
} from "@/lib/db/projects";
import { getJiraProject } from "@/lib/projects/jira";
import type { ProjectDetails } from "@/lib/projects-shared";

/**
 * GET /api/projects/[projectId]?connection=
 * One project and the repositories linked to it
 */
export function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond<ProjectDetails>(async () => {
    const access = await requireProject(request, context);
    const [project, repositories, repositoryConnections] = await Promise.all([
      access.customProject
        ? toProject(access.customProject)
        : getJiraProject(access.connectionId, access.project.projectKey),
      listProjectRepositories(access.scope, access.project),
      listRepositoryConnections(access.scope),
    ]);
    return {
      project,
      repositoryConnections,
      repositories: repositories.map(({ info }) => info),
    };
  });
}

/** PATCH /api/projects/[projectId]?connection=custom: { name } */
export function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond(async () => {
    const { id } = await requireEditableProject(request, context);
    const body = await request.json().catch(() => null);
    await renameCustomProject(id, parseName(body?.name, "The name"));
    return { success: true };
  });
}

/** DELETE /api/projects/[projectId]?connection=custom, with its tickets */
export function DELETE(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond(async () => {
    await deleteCustomProject(await requireEditableProject(request, context));
    return { success: true };
  });
}
