import "server-only";

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getCustomProject } from "@/lib/db/custom-projects";
import { canCreateWorkflows, resolveActiveGroupId } from "@/lib/db/groups";
import {
  listProjectConnections,
  listProjectRepositories,
  type ProjectRef,
  type ProjectScope,
} from "@/lib/db/projects";
import type { CustomProject } from "@/lib/db/schema";
import { getJiraSiteHost } from "@/lib/projects/jira";
import { ProjectError } from "@/lib/projects/project-error";
import {
  CUSTOM_SOURCE,
  type ProjectRepositoryInfo,
} from "@/lib/projects-shared";

const PROJECT_KEY = /^[A-Z][A-Z0-9_]*$/;

type RouteContext = { params: Promise<{ projectId: string }> };

export type ProjectAccess = {
  scope: ProjectScope;
  connectionId: string;
  project: ProjectRef;
  /** Set when the project only exists in this app */
  customProject?: CustomProject;
};

export async function requireProjectScope(
  request: Request
): Promise<ProjectScope> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    throw new ProjectError("Unauthorized", 401);
  }
  return {
    userId: session.user.id,
    activeGroupId: await resolveActiveGroupId(session.user.id),
  };
}

/**
 * Custom projects and tickets follow the rule for workflows: members of a
 * group can only look
 */
export async function requireEditor(
  { userId }: ProjectScope,
  message = "Members can only view this group's custom projects and tickets. Ask a group owner or admin for access."
): Promise<void> {
  if (!(await canCreateWorkflows(userId))) {
    throw new ProjectError(message, 403);
  }
}

/**
 * The project a request is about: its key from the path, and the Jira
 * connection from ?connection=, which must be one the user can use. For a
 * custom project the connection is "custom".
 */
export async function requireProject(
  request: Request,
  context: RouteContext
): Promise<ProjectAccess> {
  const scope = await requireProjectScope(request);
  const projectKey = (await context.params).projectId.toUpperCase();
  const connectionId = new URL(request.url).searchParams.get("connection");
  if (connectionId === CUSTOM_SOURCE) {
    const customProject = await getCustomProject(scope, projectKey);
    if (!customProject) {
      throw new ProjectError("Project not found", 404);
    }
    return {
      scope,
      connectionId,
      project: { site: CUSTOM_SOURCE, projectKey },
      customProject,
    };
  }
  const connections = await listProjectConnections(scope, ["jira"]);
  if (
    !(
      PROJECT_KEY.test(projectKey) &&
      connections.some(({ id }) => id === connectionId) &&
      connectionId
    )
  ) {
    throw new ProjectError("Project not found", 404);
  }
  const site = await getJiraSiteHost(connectionId);
  return { scope, connectionId, project: { site, projectKey } };
}

/** The custom project a request wants to change */
export async function requireEditableProject(
  request: Request,
  context: RouteContext
): Promise<CustomProject> {
  const { scope, customProject } = await requireProject(request, context);
  if (!customProject) {
    throw new ProjectError("Change Jira projects in Jira", 400);
  }
  await requireEditor(scope);
  return customProject;
}

/** The linked repository a request is about, in the project from the path */
export async function requireRepository(
  request: Request,
  context: { params: Promise<{ projectId: string; repositoryId: string }> }
): Promise<{ scope: ProjectScope; repository: ProjectRepositoryInfo }> {
  const { scope, project } = await requireProject(request, context);
  const { repositoryId } = await context.params;
  const repositories = await listProjectRepositories(scope, project);
  const repository = repositories.find(({ info }) => info.id === repositoryId);
  if (!repository) {
    throw new ProjectError("Repository not found", 404);
  }
  return { scope, repository: repository.info };
}

/** Runs a route, and turns its errors into responses */
export async function respond<T>(
  run: () => Promise<T>
): Promise<NextResponse<T | { error: string }>> {
  try {
    return NextResponse.json(await run());
  } catch (error) {
    if (error instanceof ProjectError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("Project request failed:", error);
    return NextResponse.json(
      { error: "Something went wrong. Try again." },
      { status: 500 }
    );
  }
}
