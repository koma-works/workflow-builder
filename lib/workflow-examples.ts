/**
 * Example workflows. For Jira tickets: one saves the tickets that have a label
 * each time they change and removes those that lost it, the other validates one ticket when it is started.
 * For projects: one that reads a repository when it is linked.
 * For diagrams: one that draws the architecture of a repository.
 * For releases: one that writes a project's changelog.
 */
import { findActionById } from "@/plugins";
import type { WorkflowData } from "./api-client";
import type { WorkflowNode } from "./workflow-store";

type ExampleWorkflow = Omit<WorkflowData, "id">;
type Connection = { id: string; type: string; groupId?: string | null };

/** The label that tickets need. Changed in the HasLabel and NoLabel steps. */
export const EXAMPLE_LABEL = "ai-ready";

const TICKET_ID = "{{@webhook:TicketWebhook.ticket_id}}";

const VALIDATION_FOOTER =
  "Tick an option, or reply with the question number and your answer.";

function node(
  id: string,
  label: string,
  position: { x: number; y: number },
  config: Record<string, unknown>
): WorkflowNode {
  const type = id === "webhook" ? "trigger" : "action";
  return {
    id,
    type,
    position,
    data: { label, type, config, status: "idle" },
  };
}

function webhook(fields: string[], label = "TicketWebhook"): WorkflowNode {
  return node(
    "webhook",
    label,
    { x: 0, y: 0 },
    {
      triggerType: "Webhook",
      webhookSchema: JSON.stringify(
        fields.map((name) => ({ id: name, name, type: "string" }))
      ),
    }
  );
}

function edge(source: string, target: string) {
  return { id: `${source}-${target}`, source, target, type: "animated" };
}

const TRACK_TICKETS: ExampleWorkflow = {
  name: "Track Jira tickets",
  description: `Runs when Jira calls /api/webhooks/jira-tickets. Saves the ticket and its project to the Tickets page if it has the label ${EXAMPLE_LABEL}, and removes it from there if it doesn't.`,
  nodes: [
    webhook(["ticket_id", "ticket_url"]),
    node(
      "ticket",
      "GetTicket",
      { x: 300, y: 0 },
      { actionType: "jira/get-jira-issue", issueKey: TICKET_ID }
    ),
    node(
      "label",
      "HasLabel",
      { x: 600, y: -150 },
      {
        actionType: "Condition",
        condition: `{{@ticket:GetTicket.labels}}.includes("${EXAMPLE_LABEL}")`,
      }
    ),
    node(
      "save",
      "SaveTicket",
      { x: 900, y: -150 },
      {
        actionType: "jira/save-jira-ticket",
        issueKey: "{{@ticket:GetTicket.key}}",
      }
    ),
    node(
      "no-label",
      "NoLabel",
      { x: 600, y: 150 },
      {
        actionType: "Condition",
        condition: `{{@ticket:GetTicket.labels}}.includes("${EXAMPLE_LABEL}") === false`,
      }
    ),
    node(
      "remove",
      "RemoveTicket",
      { x: 900, y: 150 },
      {
        actionType: "jira/remove-jira-ticket",
        issueKey: "{{@ticket:GetTicket.key}}",
      }
    ),
  ],
  edges: [
    edge("webhook", "ticket"),
    edge("ticket", "label"),
    edge("label", "save"),
    edge("ticket", "no-label"),
    edge("no-label", "remove"),
  ],
};

const VALIDATE_TICKET: ExampleWorkflow = {
  name: "Validate Jira ticket",
  description:
    "Reviews one ticket against the repository. Comments the open business questions on the ticket, or a plan when it is ready.",
  nodes: [
    webhook(["ticket_id", "repository_url", "base_branch"]),
    node(
      "ticket",
      "GetTicket",
      { x: 300, y: 0 },
      { actionType: "jira/get-jira-issue", issueKey: TICKET_ID }
    ),
    node(
      "review",
      "ReviewTicket",
      { x: 600, y: 0 },
      {
        actionType: "coding-agents/review-ticket",
        ticketTitle: "{{@ticket:GetTicket.key}} {{@ticket:GetTicket.summary}}",
        ticketDescription: "{{@ticket:GetTicket.description}}",
        ticketComments: "{{@ticket:GetTicket.comments}}",
        repositoryUrl: "{{@webhook:TicketWebhook.repository_url}}",
        baseBranch: "{{@webhook:TicketWebhook.base_branch}}",
        docsPath: "docs",
        agentModel: "anthropic/claude-sonnet-5.6",
        reviewTimeoutMinutes: "4",
      }
    ),
    node(
      "ready",
      "IsReady",
      { x: 900, y: -150 },
      {
        actionType: "Condition",
        condition: "{{@review:ReviewTicket.ready}} === true",
      }
    ),
    node(
      "plan",
      "CommentPlan",
      { x: 1200, y: -150 },
      {
        actionType: "jira/add-jira-comment",
        issueKey: "{{@ticket:GetTicket.key}}",
        body: "## Ready to start\n{{@review:ReviewTicket.plan}}",
      }
    ),
    node(
      "not-ready",
      "NotReady",
      { x: 900, y: 150 },
      {
        actionType: "Condition",
        condition: "{{@review:ReviewTicket.ready}} === false",
      }
    ),
    node(
      "ask",
      "AskQuestions",
      { x: 1200, y: 150 },
      {
        actionType: "jira/add-jira-comment",
        issueKey: "{{@ticket:GetTicket.key}}",
        body: `## Questions before work can start\n${VALIDATION_FOOTER}\n\n{{@review:ReviewTicket.questions}}`,
      }
    ),
  ],
  edges: [
    edge("webhook", "ticket"),
    edge("ticket", "review"),
    edge("review", "ready"),
    edge("ready", "plan"),
    edge("review", "not-ready"),
    edge("not-ready", "ask"),
  ],
};

const INITIALIZE_PROJECT: ExampleWorkflow = {
  name: "Initialize project",
  description:
    "Runs when a repository is linked to a project. Reads the code and saves what it learns for Review Ticket and the coding agents.",
  nodes: [
    webhook(
      ["project_key", "repository_url", "base_branch"],
      "LinkedRepository"
    ),
    node(
      "explore",
      "ExploreCode",
      { x: 300, y: 0 },
      {
        actionType: "coding-agents/explore-code",
        repositoryUrl: "{{@webhook:LinkedRepository.repository_url}}",
        baseBranch: "{{@webhook:LinkedRepository.base_branch}}",
        agentModel: "anthropic/claude-sonnet-5.6",
      }
    ),
    node(
      "save",
      "SaveKnowledge",
      { x: 600, y: 0 },
      {
        actionType: "coding-agents/save-knowledge",
        repositoryUrl: "{{@explore:ExploreCode.repositoryUrl}}",
        document: "{{@explore:ExploreCode.document}}",
        baseBranch: "{{@explore:ExploreCode.baseBranch}}",
        commit: "{{@explore:ExploreCode.commit}}",
      }
    ),
  ],
  edges: [edge("webhook", "explore"), edge("explore", "save")],
};

const DRAW_ARCHITECTURE: ExampleWorkflow = {
  name: "Draw architecture",
  description:
    "Reads the code of a repository and adds a diagram of its architecture to the Diagrams page.",
  nodes: [
    webhook(["repository_url", "base_branch"], "Repository"),
    node(
      "draw",
      "DrawArchitecture",
      { x: 300, y: 0 },
      {
        actionType: "coding-agents/draw-architecture",
        repositoryUrl: "{{@webhook:Repository.repository_url}}",
        baseBranch: "{{@webhook:Repository.base_branch}}",
        agentModel: "anthropic/claude-sonnet-5.6",
      }
    ),
    node(
      "save",
      "SaveDiagram",
      { x: 600, y: 0 },
      {
        actionType: "Save Diagram",
        diagramJson: "{{@draw:DrawArchitecture.diagram}}",
      }
    ),
  ],
  edges: [edge("webhook", "draw"), edge("draw", "save")],
};

const CHANGELOG_SINCE = "{{@webhook:ReleasePeriod.since}}";
const CHANGELOG_UNTIL = "{{@webhook:ReleasePeriod.until}}";
const CHANGELOG_REPOSITORIES = "{{@webhook:ReleasePeriod.repositories}}";

// The steps are in a row, because a step doesn't wait for several branches
const WRITE_CHANGELOG: ExampleWorkflow = {
  name: "Write changelog",
  description:
    "Writes the changelog of a project from the Jira tickets that were finished, the Bitbucket pull requests that were merged and the commits between two dates (since and until, such as 2026-01-31, both included).",
  nodes: [
    webhook(
      ["project_key", "repositories", "since", "until", "version"],
      "ReleasePeriod"
    ),
    node(
      "tickets",
      "FinishedTickets",
      { x: 300, y: 0 },
      {
        actionType: "jira/search-jira-issues",
        jql: `project = "{{@webhook:ReleasePeriod.project_key}}" AND statusCategory = Done AND statusCategoryChangedDate >= "${CHANGELOG_SINCE}" AND statusCategoryChangedDate <= "${CHANGELOG_UNTIL} 23:59" ORDER BY statusCategoryChangedDate DESC`,
        maxResults: "500",
      }
    ),
    node(
      "pull-requests",
      "MergedPullRequests",
      { x: 600, y: 0 },
      {
        actionType: "bitbucket/list-pull-requests",
        repositoryUrl: CHANGELOG_REPOSITORIES,
        state: "MERGED",
        since: CHANGELOG_SINCE,
        until: CHANGELOG_UNTIL,
        pageLen: "300",
      }
    ),
    node(
      "commits",
      "Commits",
      { x: 900, y: 0 },
      {
        actionType: "bitbucket/list-commits",
        repositoryUrl: CHANGELOG_REPOSITORIES,
        emptyBranch: "main",
        since: CHANGELOG_SINCE,
        until: CHANGELOG_UNTIL,
        pageLen: "500",
      }
    ),
    node(
      "write",
      "WriteChangelog",
      { x: 1200, y: 0 },
      {
        actionType: "ai-gateway/write-changelog",
        tickets: "{{@tickets:FinishedTickets.issues}}",
        pullRequests: "{{@pull-requests:MergedPullRequests.pullRequests}}",
        commits: "{{@commits:Commits.commits}}",
        version: "{{@webhook:ReleasePeriod.version}}",
        since: CHANGELOG_SINCE,
        until: CHANGELOG_UNTIL,
        audience: "users",
        changelogModel: "anthropic/claude-sonnet-5.6",
        gaps: [
          "{{@pull-requests:MergedPullRequests.failedRepositories}}",
          "{{@pull-requests:MergedPullRequests.limitedRepositories}}",
          "{{@commits:Commits.failedRepositories}}",
          "{{@commits:Commits.limitedRepositories}}",
        ].join("\n"),
      }
    ),
  ],
  edges: [
    edge("webhook", "tickets"),
    edge("tickets", "pull-requests"),
    edge("pull-requests", "commits"),
    edge("commits", "write"),
  ],
};

/**
 * Chooses the connection of each step that needs one, when there is exactly
 * one of that type. The user chooses the others in the editor.
 */
function withConnections(
  workflow: ExampleWorkflow,
  connections: Connection[]
): ExampleWorkflow {
  return {
    ...workflow,
    nodes: workflow.nodes.map((item) => {
      const action = findActionById(item.data.config?.actionType as string);
      const matches = connections.filter(
        (connection) => connection.type === action?.connectionType
      );
      if (matches.length !== 1) {
        return item;
      }
      const config = { ...item.data.config, integrationId: matches[0].id };
      return { ...item, data: { ...item.data, config } };
    }),
  };
}

/**
 * In a group, its own connections come before the user's personal ones, and
 * those of other groups are left out.
 */
function forGroup(
  connections: Connection[],
  activeGroupId: string | null | undefined
): Connection[] {
  if (!activeGroupId) {
    return connections;
  }
  const own = connections.filter(({ groupId }) => groupId === activeGroupId);
  const ownTypes = new Set(own.map(({ type }) => type));
  const personal = connections.filter(
    ({ groupId, type }) => !(groupId || ownTypes.has(type))
  );
  return [...own, ...personal];
}

export function getTicketExamples(
  allConnections: Connection[],
  activeGroupId: string | null | undefined
) {
  const connections = forGroup(allConnections, activeGroupId);
  return {
    track: withConnections(TRACK_TICKETS, connections),
    validate: withConnections(VALIDATE_TICKET, connections),
  };
}

export function getInitializationExample(connections: Connection[]) {
  return withConnections(INITIALIZE_PROJECT, connections);
}

export function getArchitectureExample(
  connections: Connection[],
  activeGroupId: string | null | undefined
) {
  return withConnections(
    DRAW_ARCHITECTURE,
    forGroup(connections, activeGroupId)
  );
}

/** Reads the tickets with the connection that the project was opened with */
export function getChangelogExample(
  connections: Connection[],
  activeGroupId: string | null | undefined,
  jiraConnectionId: string
) {
  return withConnections(
    WRITE_CHANGELOG,
    forGroup(connections, activeGroupId).filter(
      ({ id, type }) => type !== "jira" || id === jiraConnectionId
    )
  );
}

/** Whether every step that needs a connection has one */
export function hasAllConnections({ nodes }: ExampleWorkflow): boolean {
  return nodes.every(
    ({ data }) =>
      !findActionById(data.config?.actionType as string) ||
      Boolean(data.config?.integrationId)
  );
}
