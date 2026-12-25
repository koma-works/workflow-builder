import { requireProject, respond } from "@/lib/api/project-route-helpers";
import {
  listProjectRepositories,
  listRepositoryConnections,
} from "@/lib/db/projects";
import { getJiraProject } from "@/lib/projects/jira";
import type { ProjectDetails } from "@/lib/projects-shared";

/**
 * GET /api/projects/[projectId]?connection=
 * One Jira project and the repositories linked to it
 */
export function GET(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  return respond<ProjectDetails>(async () => {
    const access = await requireProject(request, context);
    const [project, repositories, repositoryConnections] = await Promise.all([
      getJiraProject(access.connectionId, access.project.projectKey),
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
