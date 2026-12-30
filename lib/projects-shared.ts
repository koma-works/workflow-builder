// Shared (client and server) types for the projects pages

/**
 * Projects and tickets that only exist in this app have this in place of a
 * Jira site and a Jira connection.
 */
export const CUSTOM_SOURCE = "custom";

export const CUSTOM_TICKET_STATUSES = ["To Do", "In Progress", "Done"] as const;

export type CustomTicketStatus = (typeof CUSTOM_TICKET_STATUSES)[number];

export function isCustomTicketStatus(
  value: unknown
): value is CustomTicketStatus {
  return CUSTOM_TICKET_STATUSES.some((status) => status === value);
}

export type RepositoryProvider = "bitbucket" | "github";

export type PullRequestState = "open" | "all";

export type Project = {
  key: string;
  name: string;
  lead: string | null;
  url: string;
  /** Jira connection the project is read with, or "custom" */
  connectionId: string;
  /** Host of the Jira site, or "custom" */
  site: string;
};

export function isCustomProject({ site }: Pick<Project, "site">): boolean {
  return site === CUSTOM_SOURCE;
}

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

/** A Jira ticket saved by the Save Ticket action, or a custom ticket */
export type SavedTicket = Ticket & {
  id: string;
  labels: string[];
  project: Project;
  run: TicketRun | null;
};

export type SavedTickets = {
  tickets: SavedTicket[];
  /** True when there are older saved tickets that were not loaded */
  hasMore: boolean;
  /** Workflows with the Save Ticket action */
  workflows: { id: string; name: string }[];
};

/** What people fill in for a custom ticket */
export type CustomTicketInput = {
  title: string;
  description: string;
  status: CustomTicketStatus;
};

export type CustomTicketDetails = {
  id: string;
  ticket: Ticket;
  project: Project;
  comments: {
    id: string;
    body: string;
    /** Null when the workflow was deleted */
    workflowName: string | null;
    createdAt: string;
  }[];
  run: TicketRun | null;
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
  status: "pending" | "running" | "waiting" | "success" | "error" | "cancelled";
  startedAt: string;
  completedAt: string | null;
};

/** The newest initialization of a linked repository */
export type RepositoryRun = Omit<TicketRun, "ticketKey"> & {
  repositoryUrl: string;
};

/** What was saved about a repository when its code was last read */
export type RepositoryKnowledge = {
  /** Markdown */
  document: string;
  branch: string | null;
  commit: string | null;
  savedAt: string | null;
};

export type AddedFileKind = "file" | "skill";

export type AddedFileContent = {
  /** Name of the file, or its path in the skill's folder */
  path: string;
  /** Base64 */
  content: string;
};

/** A file or skill that people added for the agents of a repository */
export type AddedFile = {
  id: string;
  kind: AddedFileKind;
  name: string;
  description: string;
  size: number;
  addedBy: string | null;
  updatedAt: string;
};

export type AddedFileDetails = AddedFile & { contents: AddedFileContent[] };

export type AddedFileInput = {
  kind: AddedFileKind;
  contents: AddedFileContent[];
};

// A request to a Vercel Function can have 4.5 MB, and Base64 adds a third
export const MAX_ADDED_FILE_SIZE = 3 * 1024 * 1024;

export function repositoryUrl(
  provider: RepositoryProvider,
  fullName: string
): string {
  const host = provider === "github" ? "github.com" : "bitbucket.org";
  return `https://${host}/${fullName}`;
}
