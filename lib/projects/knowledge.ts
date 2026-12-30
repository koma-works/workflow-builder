import "server-only";

import type { AiGatewayCredentials } from "@/plugins/ai-gateway/credentials";
import {
  getKnowledgePath,
  readKnowledge,
} from "@/plugins/coding-agents/knowledge";
import { fetchCredentials } from "../credential-fetcher";
import { listProjectConnections, type ProjectScope } from "../db/projects";
import type { RepositoryKnowledge } from "../projects-shared";
import { getErrorMessage } from "../utils";
import { ProjectError } from "./project-error";

// Written by the Save Knowledge step
const HEADER = /^---\n([\s\S]*?)\n---\n/;

function parseKnowledge(file: string): RepositoryKnowledge {
  const header = file.match(HEADER);
  const fields = new Map(
    header?.[1].split("\n").map((line) => {
      const [name, ...value] = line.split(": ");
      return [name, value.join(": ")];
    })
  );
  return {
    document: file.slice(header?.[0].length ?? 0).trim(),
    branch: fields.get("branch") || null,
    commit: fields.get("commit") || null,
    savedAt: fields.get("saved") || null,
  };
}

/** The Vercel projects that the group's AI Gateway connections can read */
async function listDrives(
  scope: ProjectScope
): Promise<AiGatewayCredentials[]> {
  const connections = await listProjectConnections(scope, ["ai-gateway"]);
  const credentials: AiGatewayCredentials[] = await Promise.all(
    connections.map(({ id }: { id: string }) => fetchCredentials(id))
  );
  return credentials.filter(
    ({ VERCEL_TOKEN, VERCEL_TEAM_ID, VERCEL_PROJECT_ID }) =>
      VERCEL_TOKEN && VERCEL_TEAM_ID && VERCEL_PROJECT_ID
  );
}

/**
 * What was saved about a repository, or null. Connections can have different
 * Vercel projects, each with its own drive, so the newest file is returned.
 */
export async function getRepositoryKnowledge(
  scope: ProjectScope,
  repositoryUrl: string
): Promise<RepositoryKnowledge | null> {
  const path = getKnowledgePath(repositoryUrl);
  if (!path) {
    return null;
  }
  const drives = await listDrives(scope);
  if (drives.length === 0) {
    throw new ProjectError(
      "To see saved knowledge, add an AI Gateway connection with all of its Vercel fields, or ask a group owner or admin to.",
      409
    );
  }
  const results = await Promise.allSettled(
    drives.map((credentials) => readKnowledge(credentials, path))
  );
  const [newest] = results
    .flatMap((result) =>
      result.status === "fulfilled" && result.value
        ? [parseKnowledge(result.value)]
        : []
    )
    .sort((a, b) => (b.savedAt ?? "").localeCompare(a.savedAt ?? ""));
  if (newest) {
    return newest;
  }
  // Only say that nothing was saved when every drive could be read
  const failure = results.find((result) => result.status === "rejected");
  if (failure) {
    throw new ProjectError(
      `Could not read the Vercel Drive: ${getErrorMessage(failure.reason)}`
    );
  }
  return null;
}
