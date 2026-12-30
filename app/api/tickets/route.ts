import { requireProjectScope, respond } from "@/lib/api/project-route-helpers";
import { listCustomTickets } from "@/lib/db/custom-projects";
import { listCustomTicketRuns, listTicketRuns } from "@/lib/db/projects";
import {
  listJiraTickets,
  listTicketWorkflows,
  type VisibleTicket,
} from "@/lib/db/tickets";
import {
  isCustomProject,
  type SavedTicket,
  type SavedTickets,
  type TicketRun,
} from "@/lib/projects-shared";

const MAX_TICKETS = 500;

/** The newest run of each ticket, by site and ticket key */
async function loadRuns(
  userId: string,
  tickets: Omit<SavedTicket, "run">[]
): Promise<Map<string, TicketRun>> {
  const sites = [...new Set(tickets.map(({ project }) => project.site))];
  const runs = await Promise.all(
    sites.map(async (site) => {
      const siteTickets = tickets.filter(
        ({ project }) => project.site === site
      );
      const siteRuns = isCustomProject({ site })
        ? await listCustomTicketRuns(
            userId,
            siteTickets.map(({ id }) => id)
          )
        : await listTicketRuns(userId, {
            site,
            ticketKeys: siteTickets.map(({ key }) => key),
          });
      return siteRuns.map((run) => [`${site}/${run.ticketKey}`, run] as const);
    })
  );
  return new Map(runs.flat());
}

function toSavedTicket(row: VisibleTicket): Omit<SavedTicket, "run"> {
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
  };
}

/**
 * GET /api/tickets
 * Jira tickets saved by workflows and custom tickets, last changed first, each
 * with its newest run.
 * Doesn't call Jira, so it can be polled.
 */
export function GET(request: Request) {
  return respond<SavedTickets>(async () => {
    const scope = await requireProjectScope(request);
    const [jiraTickets, customTickets, workflows] = await Promise.all([
      listJiraTickets(scope, MAX_TICKETS + 1),
      listCustomTickets(scope, MAX_TICKETS + 1),
      listTicketWorkflows(scope),
    ]);

    const rows = [...jiraTickets.map(toSavedTicket), ...customTickets].sort(
      (a, b) => (b.updated ?? "").localeCompare(a.updated ?? "")
    );
    const tickets = rows.slice(0, MAX_TICKETS);
    const runs = await loadRuns(scope.userId, tickets);

    return {
      tickets: tickets.map((ticket) => ({
        ...ticket,
        run: runs.get(`${ticket.project.site}/${ticket.key}`) ?? null,
      })),
      hasMore: rows.length > MAX_TICKETS,
      workflows,
    };
  });
}
