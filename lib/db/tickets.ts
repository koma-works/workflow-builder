import "server-only";

import { and, desc, eq, lte, type SQL, sql } from "drizzle-orm";
import {
  accessibleWorkflowCondition,
  activeGroupIntegrationCondition,
} from "./groups";
import { db } from "./index";
import {
  integrations,
  type JiraTicket,
  jiraTickets,
  type NewJiraTicket,
  workflows,
} from "./schema";

const SAVE_TICKET_STEP = JSON.stringify([
  { data: { config: { actionType: "jira/save-jira-ticket" } } },
]);

/** SQL condition: the workflow has a Save Ticket step */
export function savesTicketsCondition(): SQL {
  return sql`${workflows.nodes} @> ${SAVE_TICKET_STEP}::jsonb`;
}

/**
 * Adds the ticket, or updates it when it was saved before. Changes can arrive
 * out of order, so an older version never replaces a newer one.
 */
export async function saveJiraTicket(
  ticket: NewJiraTicket
): Promise<{ isNew: boolean }> {
  const { integrationId: _, issueId: __, ...changes } = ticket;
  const [row] = await db
    .insert(jiraTickets)
    .values(ticket)
    .onConflictDoUpdate({
      target: [jiraTickets.integrationId, jiraTickets.issueId],
      set: { ...changes, updatedAt: new Date() },
      setWhere: lte(jiraTickets.jiraUpdatedAt, ticket.jiraUpdatedAt),
    })
    // xmax is 0 only for a row that was just added
    .returning({ isNew: sql<boolean>`xmax = 0` });
  return { isNew: row?.isNew ?? false };
}

/** Saved tickets of the connections usable in the group, last changed first */
export async function listJiraTickets(
  { userId, activeGroupId }: { userId: string; activeGroupId: string | null },
  limit: number
): Promise<JiraTicket[]> {
  const rows = await db
    .select({ ticket: jiraTickets })
    .from(jiraTickets)
    .innerJoin(integrations, eq(integrations.id, jiraTickets.integrationId))
    .where(activeGroupIntegrationCondition(userId, activeGroupId))
    .orderBy(desc(jiraTickets.jiraUpdatedAt))
    .limit(limit);
  return rows.map(({ ticket }) => ticket);
}

/** Workflows the user can open that save tickets */
export async function listTicketWorkflows(userId: string) {
  return await db
    .select({ id: workflows.id, name: workflows.name })
    .from(workflows)
    .where(and(accessibleWorkflowCondition(userId), savesTicketsCondition()))
    .orderBy(workflows.createdAt);
}
