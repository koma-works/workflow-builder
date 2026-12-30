import "server-only";

import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNull,
  not,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import {
  type ProjectRepositoryInfo,
  type RepositoryConnection,
  type RepositoryProvider,
  type RepositoryRun,
  repositoryUrl,
  type TicketRun,
} from "../projects-shared";
import type { IntegrationType } from "../types/integration";
import { runStatus } from "./approvals";
import {
  accessibleWorkflowCondition,
  activeGroupIntegrationCondition,
} from "./groups";
import { db } from "./index";
import {
  integrations,
  type ProjectRepository,
  projectRepositories,
  workflowExecutions,
  workflows,
} from "./schema";
import { savesTicketsCondition } from "./tickets";

// The second one is the old action ID, in workflows saved earlier
const SAVE_KNOWLEDGE_STEPS = [
  "coding-agents/save-knowledge",
  "ai-gateway/save-knowledge",
].map((actionType) => JSON.stringify([{ data: { config: { actionType } } }]));

/** Who is asking, and the group they are working in */
export type ProjectScope = { userId: string; activeGroupId: string | null };

/** A project, identified by its site and key. The site can be "custom". */
export type ProjectRef = { site: string; projectKey: string };

/** Connections of the given types that can be used in the active group */
export async function listProjectConnections(
  { userId, activeGroupId }: ProjectScope,
  types: IntegrationType[]
) {
  return await db
    .select({
      id: integrations.id,
      name: integrations.name,
      type: integrations.type,
    })
    .from(integrations)
    .where(
      and(
        inArray(integrations.type, types),
        activeGroupIntegrationCondition(userId, activeGroupId)
      )
    )
    .orderBy(integrations.createdAt);
}

/** Bitbucket and GitHub connections that can be used in the active group */
export async function listRepositoryConnections(
  scope: ProjectScope
): Promise<RepositoryConnection[]> {
  const rows = await listProjectConnections(scope, ["bitbucket", "github"]);
  return rows.map(({ id, name, type }) => ({
    id,
    name,
    provider: type as RepositoryProvider,
  }));
}

function repositoryScopeCondition({
  userId,
  activeGroupId,
}: ProjectScope): SQL | undefined {
  return activeGroupId
    ? eq(projectRepositories.groupId, activeGroupId)
    : and(
        isNull(projectRepositories.groupId),
        eq(projectRepositories.userId, userId)
      );
}

function projectCondition({ site, projectKey }: ProjectRef): SQL | undefined {
  return and(
    eq(projectRepositories.jiraSite, site),
    eq(projectRepositories.projectKey, projectKey)
  );
}

/** How many repositories each project has */
export async function countRepositories(scope: ProjectScope) {
  return await db
    .select({
      site: projectRepositories.jiraSite,
      projectKey: projectRepositories.projectKey,
      value: count(),
    })
    .from(projectRepositories)
    .where(repositoryScopeCondition(scope))
    .groupBy(projectRepositories.jiraSite, projectRepositories.projectKey);
}

function toRepositoryInfo(
  row: ProjectRepository,
  isReadable: boolean
): ProjectRepositoryInfo {
  return {
    id: row.id,
    provider: row.provider,
    fullName: row.fullName,
    url: repositoryUrl(row.provider, row.fullName),
    defaultBranch: row.defaultBranch,
    isReadable,
  };
}

/**
 * The project's repositories, with the connection each one is read with. A
 * member may not have access to the connection another member used.
 */
export async function listProjectRepositories(
  scope: ProjectScope,
  project: ProjectRef
) {
  const [rows, connections] = await Promise.all([
    db
      .select()
      .from(projectRepositories)
      .where(and(repositoryScopeCondition(scope), projectCondition(project)))
      .orderBy(projectRepositories.fullName),
    listRepositoryConnections(scope),
  ]);
  const usableIds = new Set(connections.map(({ id }) => id));
  return rows.map((row) => ({
    integrationId: row.integrationId,
    info: toRepositoryInfo(row, usableIds.has(row.integrationId)),
  }));
}

/** Returns null when the repository is already linked to the project */
export async function linkRepository(
  scope: ProjectScope,
  { site, projectKey }: ProjectRef,
  repository: {
    provider: RepositoryProvider;
    integrationId: string;
    fullName: string;
    defaultBranch: string | null;
  }
): Promise<ProjectRepositoryInfo | null> {
  const [row] = await db
    .insert(projectRepositories)
    .values({
      ...repository,
      jiraSite: site,
      projectKey,
      groupId: scope.activeGroupId,
      userId: scope.userId,
    })
    .onConflictDoNothing()
    .returning();
  return row ? toRepositoryInfo(row, true) : null;
}

export async function unlinkRepository(
  scope: ProjectScope,
  project: ProjectRef,
  repositoryId: string
): Promise<boolean> {
  const deleted = await db
    .delete(projectRepositories)
    .where(
      and(
        eq(projectRepositories.id, repositoryId),
        repositoryScopeCondition(scope),
        projectCondition(project)
      )
    )
    .returning({ id: projectRepositories.id });
  return deleted.length > 0;
}

const ticketKey = sql<string>`${workflowExecutions.input} ->> 'ticket_id'`;
const ticketUrl = sql<string>`${workflowExecutions.input} ->> 'ticket_url'`;

/** The newest run of each custom ticket, matched by the ID in its address */
export async function listCustomTicketRuns(
  userId: string,
  ticketIds: string[]
): Promise<TicketRun[]> {
  if (ticketIds.length === 0) {
    return [];
  }
  return await queryTicketRuns(
    userId,
    inArray(sql`split_part(${ticketUrl}, '/tickets/', 2)`, ticketIds)
  );
}

/**
 * The newest run of each ticket of a Jira site, for a whole project or for the
 * given tickets. A run belongs to a ticket when its input has that ticket_id,
 * so runs started by another system count too. Workflows that only save
 * tickets are left out, because they run on every change in Jira.
 */
export async function listTicketRuns(
  userId: string,
  { site, ...tickets }: ProjectRef | { site: string; ticketKeys: string[] }
): Promise<TicketRun[]> {
  return await queryTicketRuns(
    userId,
    and(
      "ticketKeys" in tickets
        ? inArray(ticketKey, tickets.ticketKeys)
        : sql`starts_with(${ticketKey}, ${`${tickets.projectKey}-`})`,
      // Another Jira site can have a project with the same key
      or(
        sql`${ticketUrl} is null`,
        sql`lower(split_part(${ticketUrl}, '/', 3)) = ${site}`
      )
    )
  );
}

async function queryTicketRuns(
  userId: string,
  condition: SQL | undefined
): Promise<TicketRun[]> {
  const rows = await db
    .selectDistinctOn([ticketKey], {
      ticketKey,
      workflowId: workflows.id,
      workflowName: workflows.name,
      status: runStatus,
      startedAt: workflowExecutions.startedAt,
      completedAt: workflowExecutions.completedAt,
    })
    .from(workflowExecutions)
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .where(
      and(
        accessibleWorkflowCondition(userId),
        not(savesTicketsCondition()),
        condition
      )
    )
    .orderBy(ticketKey, desc(workflowExecutions.startedAt));
  return rows.map((row) => ({
    ...row,
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  }));
}

/**
 * The newest initialization of each repository: a run with that
 * repository_url of a workflow that has a Save Knowledge step
 */
export async function listRepositoryRuns(
  userId: string,
  repositoryUrls: string[]
): Promise<RepositoryRun[]> {
  if (repositoryUrls.length === 0) {
    return [];
  }
  const url = sql<string>`${workflowExecutions.input} ->> 'repository_url'`;
  const rows = await db
    .selectDistinctOn([url], {
      repositoryUrl: url,
      workflowId: workflows.id,
      workflowName: workflows.name,
      status: runStatus,
      startedAt: workflowExecutions.startedAt,
      completedAt: workflowExecutions.completedAt,
    })
    .from(workflowExecutions)
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .where(
      and(
        accessibleWorkflowCondition(userId),
        or(
          ...SAVE_KNOWLEDGE_STEPS.map(
            (step) => sql`${workflows.nodes} @> ${step}::jsonb`
          )
        ),
        inArray(url, repositoryUrls)
      )
    )
    .orderBy(url, desc(workflowExecutions.startedAt));
  return rows.map((row) => ({
    ...row,
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  }));
}
