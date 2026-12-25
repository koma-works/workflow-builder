import "server-only";

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { resolveActiveGroupId } from "@/lib/db/groups";
import {
  listProjectConnections,
  type ProjectRef,
  type ProjectScope,
} from "@/lib/db/projects";
import { getJiraSiteHost } from "@/lib/projects/jira";
import { ProjectError } from "@/lib/projects/project-error";

const PROJECT_KEY = /^[A-Z][A-Z0-9_]*$/;

type RouteContext = { params: Promise<{ projectId: string }> };

export type ProjectAccess = {
  scope: ProjectScope;
  connectionId: string;
  project: ProjectRef;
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
 * The project a request is about: its key from the path, and the Jira
 * connection from ?connection=, which must be one the user can use.
 */
export async function requireProject(
  request: Request,
  context: RouteContext
): Promise<ProjectAccess> {
  const scope = await requireProjectScope(request);
  const projectKey = (await context.params).projectId.toUpperCase();
  const connectionId = new URL(request.url).searchParams.get("connection");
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
