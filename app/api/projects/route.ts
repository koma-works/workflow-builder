import { parseName } from "@/lib/api/custom-ticket-input";
import {
  requireEditor,
  requireProjectScope,
  respond,
} from "@/lib/api/project-route-helpers";
import {
  createCustomProject,
  listCustomProjects,
  toProject,
} from "@/lib/db/custom-projects";
import { countRepositories, listProjectConnections } from "@/lib/db/projects";
import { getJiraProject, listJiraProjects } from "@/lib/projects/jira";
import { ProjectError } from "@/lib/projects/project-error";
import {
  isCustomProject,
  type Project,
  type ProjectList,
} from "@/lib/projects-shared";
import { getErrorMessage } from "@/lib/utils";

const PROJECT_KEY = /^[A-Z][A-Z0-9_]{1,9}$/;

/**
 * GET /api/projects
 * The custom projects of the active group, and its Jira projects that have a
 * linked repository
 */
export function GET(request: Request) {
  return respond<ProjectList>(async () => {
    const scope = await requireProjectScope(request);
    const [connections, counts, customProjects] = await Promise.all([
      listProjectConnections(scope, ["jira"]),
      countRepositories(scope),
      listCustomProjects(scope),
    ]);
   
    const keys = counts
      .filter((count) => !isCustomProject(count))
      .map((count) => `${count.projectKey}`);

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
    for (const project of [
      ...customProjects.map(toProject),
      ...results.flat(),
    ]) {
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

/** POST /api/projects: add a custom project, { name, key } */
export function POST(request: Request) {
  return respond<Project>(async () => {
    const scope = await requireProjectScope(request);
    await requireEditor(scope);
    const body = await request.json().catch(() => null);
    const name = parseName(body?.name, "The name");
    const key = String(body?.key ?? "")
      .trim()
      .toUpperCase();
    if (!PROJECT_KEY.test(key)) {
      throw new ProjectError(
        "The key must have 2 to 10 letters or numbers and start with a letter",
        400
      );
    }
    const project = await createCustomProject(scope, { name, key });
    if (!project) {
      throw new ProjectError(`There is already a project with key ${key}`, 409);
    }
    return toProject(project);
  });
}
