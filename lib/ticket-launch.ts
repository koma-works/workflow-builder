/**
 * Starting a webhook workflow from a project page, for one ticket or for the
 * whole project: which workflows can be started, and what they receive.
 */
import { LEGACY_ACTION_MAPPINGS } from "@/plugins/legacy-mappings";
import {
  getProjectField,
  type ProjectField,
  parseWebhookSchema,
} from "./project-fields";
import {
  CUSTOM_SOURCE,
  isCustomProject,
  type Project,
  type ProjectRepositoryInfo,
  type Ticket,
} from "./projects-shared";
import type { WorkflowNode } from "./workflow-store";

export type WebhookField = {
  name: string;
  type: string;
  description?: string;
  /** For a list: the type of its items, and the fields of object items */
  itemType?: string;
  fields?: WebhookField[];
};

/** What the page knows. Ticket values are missing when no ticket was chosen */
export type LaunchValues = Partial<
  Record<Exclude<ProjectField, "repositories">, string>
> & { repositories: ProjectRepositoryInfo[] };

/** Whether the workflow can't do anything without this field */
export function isRepositoryField({ name }: WebhookField): boolean {
  const field = getProjectField(name);
  return field === "repository_url" || field === "repositories";
}

/** Whether the workflow works on one repository, which the user picks */
export function usesOneRepository(fields: WebhookField[]): boolean {
  return (
    fields.length === 0 ||
    fields.some(({ name }) => {
      const field = getProjectField(name);
      return field === "repository_url" || field === "base_branch";
    })
  );
}

export function needsTicket(nodes: WorkflowNode[]): boolean {
  return getWebhookFields(nodes).some(
    ({ name }) => getProjectField(name) === "ticket_id"
  );
}

function hasAction(nodes: WorkflowNode[], ...actionTypes: string[]): boolean {
  return nodes.some((node) => {
    const actionType = node.data.config?.actionType as string;
    // Workflows saved earlier have the old action IDs
    return actionTypes.includes(
      LEGACY_ACTION_MAPPINGS[actionType] ?? actionType
    );
  });
}

/** Whether the workflow checks that a ticket is clear enough to start */
export function validatesTicket(nodes: WorkflowNode[]): boolean {
  return !hasAction(nodes, "coding-agents/run-coding-agent");
}

/** Whether the workflow reads a newly linked repository and saves what it learns */
export function initializesRepository(nodes: WorkflowNode[]): boolean {
  return (
    hasWebhookTrigger(nodes) &&
    hasAction(nodes, "coding-agents/save-knowledge") &&
    !needsTicket(nodes)
  );
}

/** Whether the workflow draws a repository and saves it to the Diagrams page */
export function drawsRepository(nodes: WorkflowNode[]): boolean {
  return (
    hasWebhookTrigger(nodes) &&
    hasAction(nodes, "coding-agents/draw-architecture") &&
    hasAction(nodes, "Save Diagram") &&
    !needsTicket(nodes)
  );
}

/** Whether the workflow writes a changelog for a project */
export function writesChangelog(nodes: WorkflowNode[]): boolean {
  return (
    hasWebhookTrigger(nodes) &&
    hasAction(nodes, "ai-gateway/write-changelog") &&
    !needsTicket(nodes)
  );
}

/**
 * Whether the workflow has Jira steps and no ticket_source field to skip them
 * by, so it likely fails for a custom ticket
 */
export function needsJiraTicket(nodes: WorkflowNode[]): boolean {
  return (
    nodes.some(
      ({ data }) =>
        data.enabled !== false &&
        String(data.config?.actionType).startsWith("jira/")
    ) &&
    !getWebhookFields(nodes).some(
      ({ name }) => getProjectField(name) === "ticket_source"
    )
  );
}

export function startsCodingAgent(nodes: WorkflowNode[]): boolean {
  return hasAction(
    nodes,
    "coding-agents/run-coding-agent",
    "coding-agents/build-and-test-pull-request"
  );
}

function getTrigger(nodes: WorkflowNode[]): WorkflowNode | undefined {
  return nodes.find((node) => node.data.type === "trigger");
}

export function hasWebhookTrigger(nodes: WorkflowNode[]): boolean {
  return getTrigger(nodes)?.data.config?.triggerType === "Webhook";
}

/** The fields in the request schema of the workflow's webhook trigger */
export function getWebhookFields(nodes: WorkflowNode[]): WebhookField[] {
  return parseWebhookSchema<WebhookField>(getTrigger(nodes)?.data.config);
}

export function getLaunchValues({
  project,
  repositories,
  repository,
  ticket,
}: {
  project: Project;
  repositories: ProjectRepositoryInfo[];
  repository: ProjectRepositoryInfo | undefined;
  ticket: Ticket | undefined;
}): LaunchValues {
  return {
    ...(ticket && {
      ticket_id: ticket.key,
      ticket_title: ticket.summary,
      ticket_description: ticket.description,
      // A custom ticket has a path in this app
      ticket_url: new URL(ticket.url, window.location.origin).href,
      ticket_source: isCustomProject(project) ? CUSTOM_SOURCE : "jira",
    }),
    project_key: project.key,
    repository_url: repository?.url ?? "",
    base_branch: repository?.defaultBranch ?? "",
    repositories,
  };
}

/** The repositories as the field describes them: URLs, or objects */
function getRepositoryItems(
  repositories: ProjectRepositoryInfo[],
  { itemType, fields }: Partial<WebhookField> = {}
): unknown[] {
  if (itemType === "string") {
    return repositories.map(({ url }) => url);
  }
  return repositories.map(({ url, fullName, defaultBranch }) => {
    const item = { repository_url: url, base_branch: defaultBranch ?? "" };
    if (!fields?.length) {
      return item;
    }
    return Object.fromEntries(
      fields.map(({ name }) => {
        const field = getProjectField(name);
        if (field === "repository_url" || field === "base_branch") {
          return [name, item[field]];
        }
        return [name, name === "name" ? fullName : ""];
      })
    );
  });
}

function getInitialValue(field: WebhookField, values: LaunchValues): string {
  const projectField = getProjectField(field.name);
  if (projectField !== "repositories") {
    return (projectField && values[projectField]) ?? "";
  }
  if (values.repositories.length === 0) {
    return "";
  }
  return field.type === "string"
    ? values.repositories.map(({ url }) => url).join(", ")
    : JSON.stringify(getRepositoryItems(values.repositories, field), null, 2);
}

/** What the workflow's fields start with, by field name */
export function getInitialValues(
  fields: WebhookField[],
  values: LaunchValues
): Record<string, string> {
  return Object.fromEntries(
    fields.map((field) => [field.name, getInitialValue(field, values)])
  );
}

function parseValue({ name, type }: WebhookField, value: string): unknown {
  if (type === "string") {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`${name} must be a valid ${type}`);
  }
}

/**
 * The webhook payload. It always has the page's values under their own names,
 * and the workflow's fields on top. Empty fields that aren't text are left out.
 */
export function buildPayload(
  fields: WebhookField[],
  values: Record<string, string>,
  launchValues: LaunchValues
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    ...launchValues,
    repositories: getRepositoryItems(launchValues.repositories),
  };
  for (const field of fields) {
    const value = values[field.name] ?? "";
    if (value || field.type === "string") {
      payload[field.name] = parseValue(field, value);
    }
  }
  // Runs are matched to their ticket by these values
  if (launchValues.ticket_id) {
    payload.ticket_id = launchValues.ticket_id;
  }
  if (launchValues.ticket_source === CUSTOM_SOURCE) {
    payload.ticket_url = launchValues.ticket_url;
  }
  return payload;
}
