// Shared (client and server) types for the projects pages

export type RepositoryProvider = "bitbucket" | "github";

export type PullRequestState = "open" | "all";

export type Project = {
  key: string;
  name: string;
  lead: string | null;
  url: string;
  /** Jira connection the project is read with */
  connectionId: string;
  /** Host of the Jira site */
  site: string;
};

export type ProjectSummary = Project & { repositoryCount: number };

export type ProjectList = {
  hasConnection: boolean;
  projects: ProjectSummary[];
  /** Connections that could not be read */
  failedConnections: { name: string; message: string }[];
};

export type ProjectRepositoryInfo = {
  id: string;
  provider: RepositoryProvider;
  fullName: string;
  url: string;
  defaultBranch: string | null;
  /** False when the user has no access to the connection it was linked with */
  isReadable: boolean;
};

/** A Bitbucket or GitHub connection */
export type RepositoryConnection = {
  id: string;
  name: string;
  provider: RepositoryProvider;
};

export type ProjectDetails = {
  project: Project;
  /** Connections that repositories can be linked with */
  repositoryConnections: RepositoryConnection[];
  repositories: ProjectRepositoryInfo[];
};

export type Ticket = {
  key: string;
  summary: string;
  description: string;
  status: string | null;
  statusCategory: string | null;
  issueType: string | null;
  priority: string | null;
  assignee: string | null;
  updated: string | null;
  url: string;
};

export type ProjectTickets = {
  tickets: Ticket[];
  /** True when the project has more matching tickets than were loaded */
  hasMore: boolean;
};

export type PullRequest = {
  id: number;
  repository: string;
  provider: RepositoryProvider;
  title: string;
  state: "open" | "merged" | "declined";
  author: string | null;
  sourceBranch: string;
  destinationBranch: string;
  updatedOn: string;
  url: string;
};

export type ProjectPullRequests = {
  pullRequests: PullRequest[];
  failedRepositories: { repository: string; message: string }[];
};

export type RepositoryOption = {
  fullName: string;
  description: string | null;
};

export type TicketRun = {
  ticketKey: string;
  workflowId: string;
  workflowName: string;
  status: "pending" | "running" | "success" | "error" | "cancelled";
  startedAt: string;
  completedAt: string | null;
};

export function repositoryUrl(
  provider: RepositoryProvider,
  fullName: string
): string {
  const host = provider === "github" ? "github.com" : "bitbucket.org";
  return `https://${host}/${fullName}`;
}
