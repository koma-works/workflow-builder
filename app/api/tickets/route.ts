import { requireProjectScope, respond } from "@/lib/api/project-route-helpers";
import { listTicketRuns } from "@/lib/db/projects";
import {
  listJiraTickets,
  listTicketWorkflows,
  type VisibleTicket,
} from "@/lib/db/tickets";
import type {
  SavedTicket,
  SavedTickets,
  TicketRun,
} from "@/lib/projects-shared";

const MAX_TICKETS = 500;

/** The newest run of each ticket, by site and ticket key */
async function loadRuns(
  userId: string,
  tickets: VisibleTicket[]
): Promise<Map<string, TicketRun>> {
  const sites = [...new Set(tickets.map(({ jiraSite }) => jiraSite))];
  const runs = await Promise.all(
    sites.map(async (site) => {
      const ticketKeys = tickets
        .filter(({ jiraSite }) => jiraSite === site)
        .map(({ ticketKey }) => ticketKey);
      const siteRuns = await listTicketRuns(userId, { site, ticketKeys });
      return siteRuns.map((run) => [`${site}/${run.ticketKey}`, run] as const);
    })
  );
  return new Map(runs.flat());
}

function toSavedTicket(row: VisibleTicket, run: TicketRun | null): SavedTicket {
  return {
    id: row.id,
    key: row.ticketKey,
    summary: row.summary,
    description: row.description,
    status: row.status,
    statusCategory: row.statusCategory,
    issueType: row.issueType,
    priority: row.priority,
    assignee: row.assignee,
    updated: row.jiraUpdatedAt.toISOString(),
    url: row.url,
    labels: row.labels,
    project: {
      key: row.projectKey,
      name: row.projectName,
      lead: null,
      url: new URL(`/browse/${row.projectKey}`, row.url).href,
      connectionId: row.integrationId,
      site: row.jiraSite,
    },
    run,
  };
}

/**
 * GET /api/tickets
 * Tickets saved by workflows, last changed first, each with its newest run.
 * Doesn't call Jira, so it can be polled.
 */
export function GET(request: Request) {
  return respond<SavedTickets>(async () => {
    const scope = await requireProjectScope(request);
    const [rows, workflows] = await Promise.all([
      listJiraTickets(scope, MAX_TICKETS + 1),
      listTicketWorkflows(scope),
    ]);

    const tickets = rows.slice(0, MAX_TICKETS);
    const runs = await loadRuns(scope.userId, tickets);

    return {
      tickets: tickets.map((row) =>
        toSavedTicket(row, runs.get(`${row.jiraSite}/${row.ticketKey}`) ?? null)
      ),
      hasMore: rows.length > MAX_TICKETS,
      workflows,
    };
  });
}
