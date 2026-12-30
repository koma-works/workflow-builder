import "server-only";

import {
  and,
  desc,
  eq,
  gte,
  inArray,
  lte,
  notExists,
  type SQL,
  sql,
} from "drizzle-orm";
import {
  activeGroupIntegrationCondition,
  workflowListCondition,
} from "./groups";
import { db } from "./index";
import {
  integrations,
  type JiraTicket,
  jiraTicketConnections,
  jiraTickets,
  type NewJiraTicket,
  type Workflow,
  workflows,
} from "./schema";

export const SAVE_TICKET_ACTION = "jira/save-jira-ticket";

const SAVE_TICKET_STEP = JSON.stringify([
  { data: { config: { actionType: SAVE_TICKET_ACTION } } },
]);

type TicketScope = { userId: string; activeGroupId: string | null };

/** A Jira ticket, identified by its site and Jira's own ID */
type TicketRef = { site: string; issueId: string };

/** A saved ticket, with a connection that the user can open it with */
export type VisibleTicket = JiraTicket & { integrationId: string };

/** SQL condition: the workflow has a Save Ticket step */
export function savesTicketsCondition(): SQL {
  return sql`${workflows.nodes} @> ${SAVE_TICKET_STEP}::jsonb`;
}

/**
 * Adds the ticket, or updates the copy that all groups share, and shows it to
 * everyone who can use the connection. Changes can arrive out of order, so an
 * older version never replaces a newer one. The same version is saved again,
 * because renaming a status or project in Jira doesn't change its tickets.
 */
export async function saveJiraTicket(
  integrationId: string,
  ticket: NewJiraTicket
): Promise<{ isNew: boolean }> {
  const { jiraSite, issueId, ...changes } = ticket;
  return await db.transaction(async (tx) => {
    await tx
      .insert(jiraTickets)
      .values({ ...ticket, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: [jiraTickets.jiraSite, jiraTickets.issueId],
        set: {
          ...changes,
          // Only a newer version has to be checked by the other connections
          updatedAt: sql`case when ${jiraTickets.jiraUpdatedAt} < excluded.jira_updated_at then excluded.updated_at else ${jiraTickets.updatedAt} end`,
        },
        setWhere: lte(jiraTickets.jiraUpdatedAt, ticket.jiraUpdatedAt),
      });
    const [{ ticketId }] = await tx
      .select({ ticketId: jiraTickets.id })
      .from(jiraTickets)
      .where(ticketCondition({ site: jiraSite, issueId }));
    const [row] = await tx
      .insert(jiraTicketConnections)
      .values({ ticketId, integrationId, checkedAt: new Date() })
      .onConflictDoUpdate({
        target: [
          jiraTicketConnections.ticketId,
          jiraTicketConnections.integrationId,
        ],
        set: { checkedAt: new Date() },
      })
      // xmax is 0 only for a row that was just added
      .returning({ isNew: sql<boolean>`xmax = 0` });
    return row;
  });
}

function ticketCondition({ site, issueId }: TicketRef): SQL | undefined {
  return and(eq(jiraTickets.jiraSite, site), eq(jiraTickets.issueId, issueId));
}

function ticketIdQuery(ticket: TicketRef) {
  return db
    .select({ id: jiraTickets.id })
    .from(jiraTickets)
    .where(ticketCondition(ticket));
}

/** The connections that show the ticket */
export async function listTicketConnections(
  ticket: TicketRef
): Promise<string[]> {
  const rows = await db
    .select({ id: jiraTicketConnections.integrationId })
    .from(jiraTicketConnections)
    .where(inArray(jiraTicketConnections.ticketId, ticketIdQuery(ticket)));
  return rows.map(({ id }) => id);
}

/** Records that Jira still lets these connections open the ticket */
export async function confirmJiraTicket(
  ticket: TicketRef,
  integrationIds: string[]
): Promise<void> {
  await db
    .update(jiraTicketConnections)
    .set({ checkedAt: new Date() })
    .where(
      and(
        inArray(jiraTicketConnections.ticketId, ticketIdQuery(ticket)),
        inArray(jiraTicketConnections.integrationId, integrationIds)
      )
    );
}

/**
 * Hides the ticket from these connections, and deletes it when no other
 * connection shows it. Returns whether any of them showed it.
 */
export async function hideJiraTicket(
  ticket: TicketRef,
  integrationIds: string[]
): Promise<boolean> {
  if (integrationIds.length === 0) {
    return false;
  }
  return await db.transaction(async (tx) => {
    // Waits for another group that is saving the ticket right now, so that its
    // copy isn't deleted
    const [saved] = await tx
      .select({ id: jiraTickets.id })
      .from(jiraTickets)
      .where(ticketCondition(ticket))
      .for("update");
    if (!saved) {
      return false;
    }
    const hidden = await tx
      .delete(jiraTicketConnections)
      .where(
        and(
          eq(jiraTicketConnections.ticketId, saved.id),
          inArray(jiraTicketConnections.integrationId, integrationIds)
        )
      )
      .returning({ id: jiraTicketConnections.integrationId });
    await tx
      .delete(jiraTickets)
      .where(and(eq(jiraTickets.id, saved.id), isUnused()));
    return hidden.length > 0;
  });
}

/** SQL condition: no connection shows the ticket */
function isUnused(): SQL {
  return notExists(
    db
      .select({ id: jiraTicketConnections.ticketId })
      .from(jiraTicketConnections)
      .where(eq(jiraTicketConnections.ticketId, jiraTickets.id))
  );
}

/** Deletes the tickets that no connection shows */
export async function deleteUnusedJiraTickets(): Promise<void> {
  await db.delete(jiraTickets).where(isUnused());
}

/**
 * Saved tickets of the connections usable in the group, last changed first.
 *
 * Another group can save a newer version than the one this group's connection
 * opened. The ticket is then hidden until that connection opens it again,
 * because it may have moved to a project the group can't see. The few minutes
 * are for groups whose workflows handle the same change one after the other.
 */
export async function listJiraTickets(
  { userId, activeGroupId }: TicketScope,
  limit: number,
  ticketId?: string
): Promise<VisibleTicket[]> {
  const visible = db
    .select({
      ticketId: jiraTicketConnections.ticketId,
      integrationId:
        sql<string>`min(${jiraTicketConnections.integrationId})`.as(
          "visible_integration_id"
        ),
    })
    .from(jiraTicketConnections)
    .innerJoin(
      integrations,
      eq(integrations.id, jiraTicketConnections.integrationId)
    )
    .innerJoin(jiraTickets, eq(jiraTickets.id, jiraTicketConnections.ticketId))
    .where(
      and(
        activeGroupIntegrationCondition(userId, activeGroupId),
        ticketId ? eq(jiraTickets.id, ticketId) : undefined,
        gte(
          jiraTicketConnections.checkedAt,
          sql`${jiraTickets.updatedAt} - interval '5 minutes'`
        )
      )
    )
    .groupBy(jiraTicketConnections.ticketId)
    .as("visible");
  const rows = await db
    .select({ ticket: jiraTickets, integrationId: visible.integrationId })
    .from(jiraTickets)
    .innerJoin(visible, eq(visible.ticketId, jiraTickets.id))
    .orderBy(desc(jiraTickets.jiraUpdatedAt))
    .limit(limit);
  return rows.map(({ ticket, integrationId }) => ({
    ...ticket,
    integrationId,
  }));
}

/** One saved ticket, or undefined when the user can't see it */
export async function getJiraTicket(
  scope: TicketScope,
  ticketId: string
): Promise<VisibleTicket | undefined> {
  const [ticket] = await listJiraTickets(scope, 1, ticketId);
  return ticket;
}

/** Workflows of the group the user is working in that save tickets */
export async function listTicketWorkflows({
  userId,
  activeGroupId,
}: TicketScope) {
  return await db
    .select({ id: workflows.id, name: workflows.name })
    .from(workflows)
    .where(
      and(workflowListCondition(userId, activeGroupId), savesTicketsCondition())
    )
    .orderBy(workflows.createdAt);
}

/** Workflows that save tickets, of every user and group */
export async function listSaveTicketWorkflows(): Promise<Workflow[]> {
  return await db.select().from(workflows).where(savesTicketsCondition());
}
