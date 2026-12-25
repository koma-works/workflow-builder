import { requireProjectScope, respond } from "@/lib/api/project-route-helpers";
import { countRepositories, listProjectConnections } from "@/lib/db/projects";
import { getJiraProject, listJiraProjects } from "@/lib/projects/jira";
import type { Project, ProjectList } from "@/lib/projects-shared";
import { getErrorMessage } from "@/lib/utils";

/**
 * GET /api/projects
 * The Jira projects of every Jira connection in the active group
 */
export function GET(request: Request) {
  return respond<ProjectList>(async () => {
    const scope = await requireProjectScope(request);
    const [connections, counts] = await Promise.all([
      listProjectConnections(scope, ["jira"]),
      countRepositories(scope),
    ]);
   
    const keys = counts.map((count) => `${count.projectKey}`);

    const failedConnections: ProjectList["failedConnections"] = [];
    const results = await Promise.all(
      keys.map( async (key) =>
        getJiraProject(connections.find((connection) => connection.type === "jira")?.id!, key).catch((error) => {
          failedConnections.push({
            name: "Jira",
            message: getErrorMessage(error),
          });
          return [];
        })
      )
    );

    // Two connections to one site can both list a project. Show it once.
    const projects = new Map<string, Project>();
    for (const project of results.flat()) {
      const id = `${project.site}/${project.key}`;
      if (!projects.has(id)) {
        projects.set(id, project);
      }
    }
    const countById = new Map(
      counts.map((row) => [`${row.site}/${row.projectKey}`, row.value])
    );

    return {
      hasConnection: connections.length > 0,
      projects: [...projects].map(([id, project]) => ({
        ...project,
        repositoryCount: countById.get(id) ?? 0,
      })),
      failedConnections,
    };
  });
}
