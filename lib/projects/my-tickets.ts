import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { listProjectConnections, type ProjectScope } from "@/lib/db/projects";
import { users } from "@/lib/db/schema";
import { getSite, type JiraSite, jiraGet } from "./jira";
import { ProjectError } from "./project-error";

const MAX_TICKETS = 50;
const SECONDS_PER_MINUTE = 60;
const FIELDS = [
  "summary",
  "status",
  "issuetype",
  "priority",
  "updated",
  "timeoriginalestimate",
  "timeestimate",
  "timespent",
];

type JiraUser = {
  accountId: string;
  accountType?: string;
  /** Left out when the person hides it */
  emailAddress?: string;
};

type JiraIssue = {
  id: string;
  key: string;
  fields: {
    summary?: string;
    status?: { name?: string; statusCategory?: { name?: string } };
    issuetype?: { name?: string };
    priority?: { name?: string } | null;
    updated?: string;
    timeoriginalestimate?: number | null;
    timeestimate?: number | null;
    timespent?: number | null;
  };
};

type JiraPage = { issues?: JiraIssue[]; nextPageToken?: string };

async function getEmail(userId: string): Promise<string> {
  const [user] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user?.email) {
    throw new ProjectError("Your account has no email address", 404);
  }
  return user.email.toLowerCase();
}

/** The Jira sites of the active group, each with one connection that works */
async function listSites(scope: ProjectScope): Promise<JiraSite[]> {
  const connections = await listProjectConnections(scope, ["jira"]);
  if (connections.length === 0) {
    throw new ProjectError(
      "Your current group has no Jira connection. Add one in the workflow builder.",
      404
    );
  }
  const sites = new Map<string, JiraSite>();
  for (const { id } of connections) {
    const site = await getSite(id).catch(() => null);
    if (site && !sites.has(site.host)) {
      sites.set(site.host, site);
    }
  }
  if (sites.size === 0) {
    throw new ProjectError("The Jira connections of your group don't work");
  }
  return [...sites.values()];
}

/**
 * The person's own Jira account, by the email they use here. The connection
 * often belongs to someone else, so its account is not good enough.
 */
async function findAccountId(
  site: JiraSite,
  email: string
): Promise<string | null> {
  const owner = await jiraGet<JiraUser>(site, "/rest/api/3/myself");
  if (owner.emailAddress?.toLowerCase() === email) {
    return owner.accountId;
  }
  const params = new URLSearchParams({ query: email });
  const found = await jiraGet<JiraUser[]>(
    site,
    `/rest/api/3/user/search?${params}`
  );
  const people = found.filter(
    ({ accountType, emailAddress }) =>
      accountType === "atlassian" &&
      (!emailAddress || emailAddress.toLowerCase() === email)
  );
  // With several, any choice could be someone else
  return people.length === 1 ? people[0].accountId : null;
}

async function search(
  site: JiraSite,
  jql: string,
  fields: string[]
): Promise<JiraPage> {
  const params = new URLSearchParams({
    jql,
    fields: fields.join(","),
    maxResults: String(MAX_TICKETS),
  });
  return await jiraGet<JiraPage>(site, `/rest/api/3/search/jql?${params}`);
}

function toMinutes(seconds: number | null | undefined): number | null {
  return seconds ? Math.round(seconds / SECONDS_PER_MINUTE) : null;
}

function toTicket({ key, fields }: JiraIssue, site: JiraSite) {
  return {
    key,
    summary: fields.summary ?? "",
    status: fields.status?.name ?? null,
    statusCategory: fields.status?.statusCategory?.name ?? null,
    issueType: fields.issuetype?.name ?? null,
    priority: fields.priority?.name ?? null,
    updated: fields.updated ?? null,
    url: `${site.baseUrl}/browse/${key}`,
    estimateMinutes: toMinutes(fields.timeoriginalestimate),
    remainingMinutes: toMinutes(fields.timeestimate),
    loggedMinutes: toMinutes(fields.timespent),
  };
}

async function requireAccounts(scope: ProjectScope) {
  const [email, sites] = await Promise.all([
    getEmail(scope.userId),
    listSites(scope),
  ]);
  const found = await Promise.allSettled(
    sites.map(async (site) => ({
      site,
      accountId: await findAccountId(site, email),
    }))
  );
  const accounts = found.flatMap((result) =>
    result.status === "fulfilled" && result.value.accountId
      ? [{ site: result.value.site, accountId: result.value.accountId }]
      : []
  );
  if (accounts.length > 0) {
    return accounts;
  }
  const failed = found.find((result) => result.status === "rejected");
  throw (
    failed?.reason ??
    new ProjectError(
      `No Jira account was found for ${email}. Use the same email in Jira and in the workflow builder.`,
      404
    )
  );
}

/**
 * Tickets assigned to the person, in Jira itself, last changed first. With a
 * date, those they had at any time and that changed since then, done or not.
 */
export async function listMyTickets(
  scope: ProjectScope,
  updatedSince?: string
) {
  const accounts = await requireAccounts(scope);
  const pages = await Promise.all(
    accounts.map(async ({ site, accountId }) => {
      const condition = updatedSince
        ? `assignee WAS "${accountId}" AND updated >= "${updatedSince}"`
        : `assignee = "${accountId}" AND statusCategory != Done`;
      const page = await search(
        site,
        `${condition} ORDER BY updated DESC`,
        FIELDS
      );
      return {
        tickets: (page.issues ?? []).map((issue) => toTicket(issue, site)),
        hasMore: Boolean(page.nextPageToken),
      };
    })
  );
  return {
    tickets: pages
      .flatMap(({ tickets }) => tickets)
      .sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? "")),
    hasMore: pages.some(({ hasMore }) => hasMore),
  };
}

/** What Tempo needs to log time: the IDs behind the person and ticket keys */
export async function getWorklogIds(scope: ProjectScope, keys: string[]) {
  const accounts = await requireAccounts(scope);
  // An Atlassian account is the same on every site
  const [{ accountId }] = accounts;
  if (keys.length === 0) {
    return { accountId, tickets: [] };
  }
  const wanted = keys.map((key) => key.toUpperCase());
  const found = await Promise.allSettled(
    accounts.map(({ site }) =>
      search(site, `key IN (${wanted.join(",")})`, ["summary"])
    )
  );
  const tickets = found.flatMap((result) =>
    result.status === "fulfilled"
      ? (result.value.issues ?? []).map(({ id, key }) => ({ id, key }))
      : []
  );
  const failed = found.find((result) => result.status === "rejected");
  // Jira refuses the whole search when it doesn't know one of the keys
  if (tickets.length === 0 && failed) {
    throw failed.reason;
  }
  for (const key of wanted) {
    if (tickets.filter((ticket) => ticket.key === key).length > 1) {
      throw new ProjectError(`${key} exists on more than one Jira site`, 409);
    }
  }
  return { accountId, tickets };
}
