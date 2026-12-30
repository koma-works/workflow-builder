import "server-only";

import type { ProjectScope } from "@/lib/db/projects";
import {
  confirmJiraTicket,
  getJiraTicket,
  hideJiraTicket,
  listTicketConnections,
  saveJiraTicket,
} from "@/lib/db/tickets";
import { getJiraSiteHost, readJiraTicket } from "./jira";
import { ProjectError } from "./project-error";
import { type Access, checkAccess } from "./ticket-access";

/** Access to the ticket, for a connection that may now point to another site */
async function checkConnection(
  connectionId: string,
  site: string,
  issueId: string
): Promise<Access["state"]> {
  const host = await getJiraSiteHost(connectionId).catch(() => null);
  if (host === null) {
    return "unknown";
  }
  return host === site
    ? (await checkAccess(connectionId, issueId)).state
    : "closed";
}

/**
 * Updates a saved ticket with what Jira has now. All groups share the saved
 * ticket, so like for a call from Jira, every connection that shows it is
 * checked before the new version is saved.
 *
 * A ticket without its label stays, because only the group's workflow knows
 * which label it needs. Returns false when Jira no longer lets the user's
 * connection open the ticket, which removes it.
 */
export async function syncJiraTicket(
  scope: ProjectScope,
  ticketId: string
): Promise<boolean> {
  const ticket = await getJiraTicket(scope, ticketId);
  if (!ticket) {
    throw new ProjectError("Ticket not found", 404);
  }

  // By Jira's own ID, because the key changes when a ticket moves
  const { jiraSite: site, issueId } = ticket;
  const ref = { site, issueId };
  const connections = await Promise.all(
    (await listTicketConnections(ref)).map(async (id) => ({
      id,
      state: await checkConnection(id, site, issueId),
    }))
  );
  const idsWith = (state: Access["state"]) =>
    connections.filter((item) => item.state === state).map(({ id }) => id);
  await confirmJiraTicket(ref, idsWith("open"));
  await hideJiraTicket(ref, idsWith("closed"));

  const visible = await getJiraTicket(scope, ticketId);
  if (!visible) {
    return false;
  }
  await saveJiraTicket(
    visible.integrationId,
    await readJiraTicket(visible.integrationId, issueId)
  );
  return true;
}
