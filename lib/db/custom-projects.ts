import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import {
  CUSTOM_SOURCE,
  type CustomTicketDetails,
  type CustomTicketInput,
  type CustomTicketStatus,
  type Project,
  type SavedTicket,
  type Ticket,
} from "../projects-shared";
import { getWorkflowGroupIds, managedGroupIdsQuery } from "./groups";
import { db } from "./index";
import type { ProjectScope } from "./projects";
import {
  type CustomProject,
  type CustomTicket,
  customProjects,
  customTicketComments,
  customTickets,
  projectRepositories,
  workflowExecutions,
  workflows,
} from "./schema";

const TICKET_KEY = /^([A-Z][A-Z0-9_]*)-(\d{1,9})$/;
const TICKET_NUMBER = /^\d{1,9}$/;
const TICKET_PATH = /\/tickets\/([^/?#]+)/;
const LIKE_SYMBOLS = /[\\%_]/g;

/** SQL condition: the project belongs to where the user is working now */
function scopeCondition({ userId, activeGroupId }: ProjectScope) {
  return activeGroupId
    ? eq(customProjects.groupId, activeGroupId)
    : and(isNull(customProjects.groupId), eq(customProjects.userId, userId));
}

export function toProject({ key, name }: CustomProject): Project {
  return {
    key,
    name,
    lead: null,
    url: `/projects/${key}?connection=${CUSTOM_SOURCE}`,
    connectionId: CUSTOM_SOURCE,
    site: CUSTOM_SOURCE,
  };
}

function getTicketUrl(ticketId: string): string {
  return `/tickets/${ticketId}`;
}

function toTicket(ticket: CustomTicket, projectKey: string): Ticket {
  return {
    key: `${projectKey}-${ticket.number}`,
    summary: ticket.title,
    description: ticket.description,
    status: ticket.status,
    statusCategory: ticket.status,
    issueType: null,
    priority: null,
    assignee: null,
    updated: ticket.updatedAt.toISOString(),
    url: getTicketUrl(ticket.id),
  };
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export async function listCustomProjects(
  scope: ProjectScope
): Promise<CustomProject[]> {
  return await db
    .select()
    .from(customProjects)
    .where(scopeCondition(scope))
    .orderBy(customProjects.name);
}

export async function getCustomProject(
  scope: ProjectScope,
  key: string
): Promise<CustomProject | undefined> {
  const [project] = await db
    .select()
    .from(customProjects)
    .where(and(scopeCondition(scope), eq(customProjects.key, key)))
    .limit(1);
  return project;
}

/** Returns undefined when the group already has a custom project with the key */
export async function createCustomProject(
  { userId, activeGroupId }: ProjectScope,
  project: { key: string; name: string }
): Promise<CustomProject | undefined> {
  const [row] = await db
    .insert(customProjects)
    .values({ ...project, userId, groupId: activeGroupId })
    .onConflictDoNothing()
    .returning();
  return row;
}

export async function renameCustomProject(id: string, name: string) {
  await db
    .update(customProjects)
    .set({ name })
    .where(eq(customProjects.id, id));
}

/** Deletes the project with its tickets and the links to its repositories */
export async function deleteCustomProject({
  id,
  key,
  groupId,
  userId,
}: CustomProject) {
  await db.transaction(async (tx) => {
    await tx
      .delete(projectRepositories)
      .where(
        and(
          eq(projectRepositories.jiraSite, CUSTOM_SOURCE),
          eq(projectRepositories.projectKey, key),
          groupId
            ? eq(projectRepositories.groupId, groupId)
            : and(
                isNull(projectRepositories.groupId),
                eq(projectRepositories.userId, userId)
              )
        )
      );
    await tx.delete(customProjects).where(eq(customProjects.id, id));
  });
}

// ---------------------------------------------------------------------------
// Tickets
// ---------------------------------------------------------------------------

function searchCondition(
  { key }: CustomProject,
  search: string,
  includeDone: boolean
): SQL | undefined {
  const text = search.trim();
  // A ticket number or key finds that ticket, also when it is done
  const [, projectKey, number] = TICKET_KEY.exec(text.toUpperCase()) ?? [];
  if (projectKey === key || TICKET_NUMBER.test(text)) {
    return eq(customTickets.number, Number(number ?? text));
  }
  const pattern = `%${text.replace(LIKE_SYMBOLS, "\\$&")}%`;
  return and(
    includeDone ? undefined : ne(customTickets.status, "Done"),
    text
      ? or(
          ilike(customTickets.title, pattern),
          ilike(customTickets.description, pattern)
        )
      : undefined
  );
}

/** Tickets of the project, last changed first */
export async function searchCustomTickets(
  project: CustomProject,
  {
    search,
    includeDone,
    limit,
  }: { search: string; includeDone: boolean; limit: number }
): Promise<Ticket[]> {
  const rows = await db
    .select()
    .from(customTickets)
    .where(
      and(
        eq(customTickets.projectId, project.id),
        searchCondition(project, search, includeDone)
      )
    )
    .orderBy(desc(customTickets.updatedAt))
    .limit(limit);
  return rows.map((row) => toTicket(row, project.key));
}

export async function listCustomTicketIds(projectId: string) {
  const rows = await db
    .select({ id: customTickets.id })
    .from(customTickets)
    .where(eq(customTickets.projectId, projectId));
  return rows.map(({ id }) => id);
}

/** Tickets of every custom project, last changed first */
export async function listCustomTickets(
  scope: ProjectScope,
  limit: number
): Promise<Omit<SavedTicket, "run">[]> {
  const rows = await db
    .select({ ticket: customTickets, project: customProjects })
    .from(customTickets)
    .innerJoin(customProjects, eq(customProjects.id, customTickets.projectId))
    .where(scopeCondition(scope))
    .orderBy(desc(customTickets.updatedAt))
    .limit(limit);
  return rows.map(({ ticket, project }) => ({
    ...toTicket(ticket, project.key),
    id: ticket.id,
    labels: [],
    project: toProject(project),
  }));
}

export async function getCustomTicket(
  scope: ProjectScope,
  ticketId: string
): Promise<Omit<CustomTicketDetails, "run"> | undefined> {
  const [row] = await db
    .select({ ticket: customTickets, project: customProjects })
    .from(customTickets)
    .innerJoin(customProjects, eq(customProjects.id, customTickets.projectId))
    .where(and(eq(customTickets.id, ticketId), scopeCondition(scope)))
    .limit(1);
  if (!row) {
    return;
  }
  const comments = await db
    .select({
      id: customTicketComments.id,
      body: customTicketComments.body,
      workflowName: workflows.name,
      createdAt: customTicketComments.createdAt,
    })
    .from(customTicketComments)
    .leftJoin(workflows, eq(workflows.id, customTicketComments.workflowId))
    .where(eq(customTicketComments.ticketId, ticketId))
    .orderBy(asc(customTicketComments.createdAt));
  return {
    id: row.ticket.id,
    ticket: toTicket(row.ticket, row.project.key),
    project: toProject(row.project),
    comments: comments.map((comment) => ({
      ...comment,
      createdAt: comment.createdAt.toISOString(),
    })),
  };
}

export async function createCustomTicket(
  project: CustomProject,
  input: CustomTicketInput
): Promise<Ticket> {
  return await db.transaction(async (tx) => {
    // Locks the project, so two new tickets can't get the same number
    const [{ number }] = await tx
      .update(customProjects)
      .set({ lastTicketNumber: sql`${customProjects.lastTicketNumber} + 1` })
      .where(eq(customProjects.id, project.id))
      .returning({ number: customProjects.lastTicketNumber });
    const [ticket] = await tx
      .insert(customTickets)
      .values({ ...input, projectId: project.id, number })
      .returning();
    return toTicket(ticket, project.key);
  });
}

export async function updateCustomTicket(
  ticketId: string,
  changes: Partial<CustomTicketInput>
) {
  await db
    .update(customTickets)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(customTickets.id, ticketId));
}

export async function deleteCustomTicket(ticketId: string) {
  await db.delete(customTickets).where(eq(customTickets.id, ticketId));
}

// ---------------------------------------------------------------------------
// Changes made by a workflow
// ---------------------------------------------------------------------------

/**
 * SQL condition: the workflow may change tickets of the project. A workflow of
 * a group works on that group's projects. One in no group works on those that
 * its creator may change.
 */
async function workflowCondition(workflow: {
  id: string;
  userId: string;
}): Promise<SQL | undefined> {
  const groupIds = await getWorkflowGroupIds(workflow.id);
  if (groupIds.length > 0) {
    return inArray(customProjects.groupId, groupIds);
  }
  return or(
    inArray(customProjects.groupId, managedGroupIdsQuery(workflow.userId)),
    and(
      isNull(customProjects.groupId),
      eq(customProjects.userId, workflow.userId)
    )
  );
}

/** By its address in this app or by its key */
function ticketCondition(reference: string): SQL | undefined {
  const id = TICKET_PATH.exec(reference)?.[1];
  if (id) {
    return eq(customTickets.id, id);
  }
  const [, projectKey, number] =
    TICKET_KEY.exec(reference.trim().toUpperCase()) ?? [];
  return projectKey
    ? and(
        eq(customProjects.key, projectKey),
        eq(customTickets.number, Number(number))
      )
    : undefined;
}

/**
 * Sets the status of a custom ticket and adds a comment to it, for a run of a
 * workflow. Throws an error that can be shown to the user.
 */
export async function updateTicketFromRun(
  executionId: string,
  reference: string,
  { status, comment }: { status?: CustomTicketStatus; comment?: string }
): Promise<{ key: string; status: string; url: string }> {
  const condition = ticketCondition(reference);
  if (!condition) {
    throw new Error(
      `"${reference}" is not a ticket. Use the ticket_url or ticket_id of a custom ticket.`
    );
  }
  const [workflow] = await db
    .select({ id: workflows.id, userId: workflows.userId })
    .from(workflowExecutions)
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .where(eq(workflowExecutions.id, executionId));
  if (!workflow) {
    throw new Error("The run of this step was not found");
  }
  const found = await db
    .select({
      id: customTickets.id,
      number: customTickets.number,
      projectKey: customProjects.key,
    })
    .from(customTickets)
    .innerJoin(customProjects, eq(customProjects.id, customTickets.projectId))
    .where(and(condition, await workflowCondition(workflow)))
    .limit(2);
  if (found.length === 0) {
    throw new Error(
      `No custom ticket ${reference} in the group of this workflow. For a Jira ticket, use the Jira steps.`
    );
  }
  if (found.length > 1) {
    throw new Error(
      `More than one of this workflow's groups has a ticket ${reference}. Use its ticket_url instead.`
    );
  }

  const [{ id, number, projectKey }] = found;
  return await db.transaction(async (tx) => {
    const [ticket] = await tx
      .update(customTickets)
      .set({ ...(status && { status }), updatedAt: new Date() })
      .where(eq(customTickets.id, id))
      .returning({ status: customTickets.status });
    if (!ticket) {
      throw new Error(`The ticket ${reference} was deleted`);
    }
    if (comment) {
      await tx
        .insert(customTicketComments)
        .values({ ticketId: id, workflowId: workflow.id, body: comment });
    }
    return {
      key: `${projectKey}-${number}`,
      status: ticket.status,
      url: getTicketUrl(id),
    };
  });
}
