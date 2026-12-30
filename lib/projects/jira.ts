import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import type { NewJiraTicket } from "@/lib/db/schema";
import type { Project, ProjectTickets } from "@/lib/projects-shared";
import { getJiraIssueStep } from "@/plugins/jira/steps/get-jira-issue";
import { searchJiraIssuesStep } from "@/plugins/jira/steps/search-jira-issues";
import { ProjectError } from "./project-error";

const PAGE_SIZE = 10;
const MAX_PROJECTS = 20;
const MAX_TICKETS = 50;

const TRAILING_SLASHES = /\/+$/;
const TICKET_NUMBER = /^\d+$/;
const TICKET_KEY = /^[a-z][a-z0-9_]*-\d+$/i;
// Anything else can have a meaning in Jira text search
const NOT_LETTER_OR_NUMBER = /[^\p{L}\p{N}]+/gu;

type JiraProject = {
  key: string;
  name: string;
  lead?: { displayName?: string };
};

export type JiraSite = { baseUrl: string; host: string; authorization: string };

/** Accepts "my-team", "my-team.atlassian.net" or a full URL */
function getBaseUrl(site: string): string {
  const trimmed = site.trim().replace(TRAILING_SLASHES, "");
  if (trimmed.startsWith("http")) {
    return trimmed;
  }
  return trimmed.includes(".")
    ? `https://${trimmed}`
    : `https://${trimmed}.atlassian.net`;
}

export async function getSite(connectionId: string): Promise<JiraSite> {
  const credentials = await fetchCredentials(connectionId);
  const { JIRA_SITE_URL, JIRA_EMAIL, JIRA_API_TOKEN } = credentials;
  if (!(JIRA_SITE_URL && JIRA_EMAIL && JIRA_API_TOKEN)) {
    throw new ProjectError(
      "The Jira connection needs a site URL, an email and an API token"
    );
  }
  const baseUrl = getBaseUrl(JIRA_SITE_URL);
  const authorization = `Basic ${Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString("base64")}`;
  return { baseUrl, host: new URL(baseUrl).host.toLowerCase(), authorization };
}

export async function jiraGet<T>(site: JiraSite, path: string): Promise<T> {
  const response = await fetch(`${site.baseUrl}${path}`, {
    headers: { Accept: "application/json", Authorization: site.authorization },
    cache: "no-store",
  });
  if (response.ok) {
    return (await response.json()) as T;
  }
  if (response.status === 401) {
    throw new ProjectError("Jira rejected the email or API token");
  }
  if (response.status === 404) {
    throw new ProjectError("Project not found in Jira", 404);
  }
  const body = (await response.json().catch(() => ({}))) as {
    errorMessages?: string[];
  };
  throw new ProjectError(
    body.errorMessages?.join("; ") || `Jira answered HTTP ${response.status}`
  );
}

function toProject(
  project: JiraProject,
  site: JiraSite,
  connectionId: string
): Project {
  return {
    key: project.key,
    name: project.name,
    lead: project.lead?.displayName ?? null,
    url: `${site.baseUrl}/browse/${project.key}`,
    connectionId,
    site: site.host,
  };
}

/** Host of the Jira site, without asking Jira */
export async function getJiraSiteHost(connectionId: string): Promise<string> {
  return (await getSite(connectionId)).host;
}

/**
 * The ticket's ID when the connection can open it, and null when Jira says it
 * can't. Jira answers the same for a ticket that doesn't exist.
 */
export async function findTicketId(
  connectionId: string,
  ticketKey: string
): Promise<string | null> {
  const site = await getSite(connectionId);
  const response = await fetch(
    `${site.baseUrl}/rest/api/3/issue/${encodeURIComponent(ticketKey)}?fields=project`,
    {
      headers: {
        Accept: "application/json",
        Authorization: site.authorization,
      },
      cache: "no-store",
    }
  );
  if (response.status === 403 || response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new ProjectError(`Jira answered HTTP ${response.status}`);
  }
  return ((await response.json()) as { id: string }).id;
}

/** Reads a ticket, by its key or Jira's own ID, in the form it is saved in */
export async function readJiraTicket(
  connectionId: string,
  issueKey: string
): Promise<NewJiraTicket> {
  const result = await getJiraIssueStep({
    issueKey,
    integrationId: connectionId,
  });
  if (!result.success) {
    throw new ProjectError(result.error.message);
  }
  const issue = result.data;
  const projectKey = issue.projectKey ?? issue.key.split("-")[0];
  return {
    jiraSite: new URL(issue.url).host.toLowerCase(),
    issueId: issue.id,
    ticketKey: issue.key,
    projectKey,
    projectName: issue.projectName ?? projectKey,
    summary: issue.summary,
    description: issue.description,
    status: issue.status ?? null,
    statusCategory: issue.statusCategory ?? null,
    issueType: issue.issueType ?? null,
    priority: issue.priority ?? null,
    assignee: issue.assignee ?? null,
    labels: issue.labels,
    url: issue.url,
    jiraUpdatedAt: issue.updated ? new Date(issue.updated) : new Date(),
  };
}

export async function listJiraProjects(
  connectionId: string
): Promise<Project[]> {
  const site = await getSite(connectionId);
  const projects: Project[] = [];
  let isLast = false;
  while (!isLast && projects.length < MAX_PROJECTS) {
    const params = new URLSearchParams({
      startAt: String(projects.length),
      maxResults: String(PAGE_SIZE),
      orderBy: "name",
      expand: "lead, comments",
    });
    // Each page starts where the one before ended
    const page = await jiraGet<{ values: JiraProject[]; isLast?: boolean }>(
      site,
      `/rest/api/3/project/search?${params}`
    );
    projects.push(
      ...page.values.map((project) => toProject(project, site, connectionId))
    );
    isLast = page.isLast !== false || page.values.length === 0;
  }
  return projects;
}

export async function getJiraProject(
  connectionId: string,
  projectKey: string
): Promise<Project> {
  const site = await getSite(connectionId);
  const project = await jiraGet<JiraProject>(
    site,
    `/rest/api/3/project/${encodeURIComponent(projectKey)}`
  );
  return toProject(project, site, connectionId);
}

function buildTicketQuery(
  projectKey: string,
  search: string,
  includeDone: boolean,
  statuses: string[] | null = ["Backlog", "To Do", "In Progress"],
  assignee: string | null = "null"
): string {
  const text = search.trim();
  // A ticket number or key finds that ticket, also when it is done
  if (TICKET_NUMBER.test(text)) {
    return `project = "${projectKey}" AND key = "${projectKey}-${text}"`;
  }
  if (TICKET_KEY.test(text)) {
    return `project = "${projectKey}" AND key = "${text.toUpperCase()}"`;
  }
  // Lower case, because AND, OR and NOT are operators
  const words = text.replace(NOT_LETTER_OR_NUMBER, " ").trim().toLowerCase();
  return [
    `project = "${projectKey}"`,
    ...(includeDone ? [] : ["statusCategory != Done"]),
    ...(words ? [`text ~ "${words}"`] : []),
    ...(statuses && statuses.length > 0
      ? [`status IN (${statuses.map((status) => `"${status}"`).join(",")})`]
      : []),
    ...(assignee ? [`assignee = "${assignee}"`] : []),
  ]
    .join(" AND ")
    .concat(" ORDER BY updated DESC");
}

export async function searchTickets(
  connectionId: string,
  projectKey: string,
  {
    search,
    includeDone,
    statuses,
    assignee,
  }: {
    search: string;
    includeDone: boolean;
    statuses: string[] | null;
    assignee: string | null;
  }
): Promise<ProjectTickets> {
  const result = await searchJiraIssuesStep({
    integrationId: connectionId,
    jql: buildTicketQuery(projectKey, search, includeDone, statuses, assignee),
    maxResults: MAX_TICKETS,
  });
  if (!result.success) {
    throw new ProjectError(result.error.message);
  }
  return {
    tickets: result.data.issues.map((issue) => ({
      key: issue.key,
      summary: issue.summary,
      description: issue.description,
      status: issue.status ?? null,
      statusCategory: issue.statusCategory ?? null,
      issueType: issue.issueType ?? null,
      priority: issue.priority ?? null,
      assignee: issue.assignee ?? null,
      updated: issue.updated ?? null,
      url: issue.url,
    })),
    hasMore: Boolean(result.data.nextPageToken),
  };
}
