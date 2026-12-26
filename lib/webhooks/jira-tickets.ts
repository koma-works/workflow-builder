import "server-only";

import { listApiKeyConnections } from "@/lib/db/integrations";
import type { ApiKey, Workflow } from "@/lib/db/schema";
import {
  confirmJiraTicket,
  hideJiraTicket,
  listSaveTicketWorkflows,
  listTicketConnections,
  SAVE_TICKET_ACTION,
} from "@/lib/db/tickets";
import { findTicketId, getJiraSiteHost } from "@/lib/projects/jira";
import { hasWebhookTrigger } from "@/lib/ticket-launch";
import type { WorkflowNode } from "@/lib/workflow-store";
import { startWebhookRun } from "./start-run";
import { WebhookError } from "./webhook-error";

const TICKET_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

type ChangedTicket = { site: string; key: string; url: string };

/** What a connection gets from Jira: "unknown" when Jira gave no answer */
type Access =
  | { state: "open"; issueId: string }
  | { state: "closed" | "unknown" };

function parseTicket(body: unknown): ChangedTicket {
  const { ticket_id: id, ticket_url: url } = (body ?? {}) as Record<
    string,
    unknown
  >;
  const key = String(id ?? "")
    .trim()
    .toUpperCase();
  if (!TICKET_KEY.test(key)) {
    throw new WebhookError("ticket_id must be a ticket key like PROJ-123", 400);
  }
  if (typeof url !== "string" || !URL.canParse(url)) {
    throw new WebhookError("ticket_url must be the address of the ticket", 400);
  }
  return { site: new URL(url).host.toLowerCase(), key, url };
}

/** Those of the connections that belong to the site */
async function filterBySite(
  connectionIds: string[],
  site: string
): Promise<string[]> {
  const hosts = await Promise.all(
    connectionIds.map((id) => getJiraSiteHost(id).catch(() => null))
  );
  return connectionIds.filter((_, index) => hosts[index] === site);
}

async function checkAccess(
  connectionId: string,
  ticketKey: string
): Promise<Access> {
  try {
    const issueId = await findTicketId(connectionId, ticketKey);
    return issueId ? { state: "open", issueId } : { state: "closed" };
  } catch (error) {
    console.error("[Jira webhook] Could not check a connection:", error);
    return { state: "unknown" };
  }
}

/** The connections that the workflow saves tickets with */
function getSaveConnections({ nodes }: Workflow): string[] {
  return (nodes as WorkflowNode[])
    .filter(
      ({ data }) =>
        data.enabled !== false && data.config?.actionType === SAVE_TICKET_ACTION
    )
    .map(({ data }) => data.config?.integrationId)
    .filter((id): id is string => typeof id === "string" && id !== "");
}

/**
 * Handles a changed ticket for every group. Starts each webhook workflow that
 * has a Save Ticket step with a connection to the ticket's site, unless that
 * connection can't open the ticket. The workflow then decides if it wants the
 * ticket, for example by its label.
 *
 * The API key may belong to any group, so its own connections must be able to
 * open the ticket. This way only someone who can see the ticket in Jira can
 * start workflows of other groups with it.
 */
export async function handleJiraTicketChange(
  apiKey: ApiKey,
  body: unknown
): Promise<number> {
  const ticket = parseTicket(body);
  const access = new Map<string, Promise<Access>>();
  const getAccess = (connectionId: string) => {
    const known = access.get(connectionId);
    if (known) {
      return known;
    }
    const check = checkAccess(connectionId, ticket.key);
    access.set(connectionId, check);
    return check;
  };

  const ownConnections = await filterBySite(
    await listApiKeyConnections(apiKey, "jira"),
    ticket.site
  );
  const ownAccess = await Promise.all(ownConnections.map(getAccess));
  const opened = ownAccess.find((result) => result.state === "open");
  if (opened?.state !== "open") {
    throw new WebhookError(
      `No Jira connection of this API key can open ${ticket.key} on ${ticket.site}`,
      403
    );
  }

  const candidates = (await listSaveTicketWorkflows())
    .filter(({ nodes }) => hasWebhookTrigger(nodes as WorkflowNode[]))
    .map((workflow) => ({
      workflow,
      connectionIds: getSaveConnections(workflow),
    }));
  const ref = { site: ticket.site, issueId: opened.issueId };
  const connectionIds = await filterBySite(
    [...new Set(candidates.flatMap((candidate) => candidate.connectionIds))],
    ticket.site
  );

  // Before anything new is saved, so that no group sees a change that its own
  // connection can't open
  const checkedIds = [
    ...new Set([...connectionIds, ...(await listTicketConnections(ref))]),
  ];
  const results = await Promise.all(
    checkedIds.map(async (id) => ({ id, ...(await getAccess(id)) }))
  );
  const idsWith = (state: Access["state"]) =>
    results.filter((result) => result.state === state).map(({ id }) => id);
  await confirmJiraTicket(ref, idsWith("open"));
  await hideJiraTicket(ref, idsWith("closed"));

  // A connection without an answer still starts its workflow, whose run then
  // shows what is wrong with it
  const closedIds = idsWith("closed");
  const usableIds = connectionIds.filter((id) => !closedIds.includes(id));
  const started = await Promise.all(
    candidates
      .filter((candidate) =>
        candidate.connectionIds.some((id) => usableIds.includes(id))
      )
      .map(async ({ workflow }) => {
        try {
          await startWebhookRun(workflow, {
            ticket_id: ticket.key,
            ticket_url: ticket.url,
          });
          return true;
        } catch (error) {
          // One broken workflow doesn't stop those of the other groups
          console.error(`[Jira webhook] Skipped ${workflow.id}:`, error);
          return false;
        }
      })
  );
  return started.filter(Boolean).length;
}
