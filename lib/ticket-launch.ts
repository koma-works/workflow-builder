/**
 * Starting a webhook workflow from a ticket: which workflows can be started,
 * and what they receive.
 */
import type { ProjectRepositoryInfo, Ticket } from "./projects-shared";
import type { WorkflowNode } from "./workflow-store";

export type WebhookField = {
  name: string;
  type: string;
  description?: string;
};

const TICKET_FIELDS = [
  "ticket_id",
  "ticket_title",
  "ticket_description",
  "ticket_url",
  "project_key",
  "repository_url",
  "base_branch",
] as const;

type TicketField = (typeof TICKET_FIELDS)[number];

// Other names a workflow may use for the same value, without case or symbols
const FIELD_NAMES: Record<TicketField, string[]> = {
  ticket_id: [
    "ticketid",
    "ticketkey",
    "ticket",
    "issueid",
    "issuekey",
    "issue",
    "jiraid",
    "jirakey",
    "key",
  ],
  ticket_title: ["tickettitle", "ticketsummary", "title", "summary"],
  ticket_description: ["ticketdescription", "description"],
  ticket_url: ["ticketurl", "issueurl", "jiraurl"],
  project_key: ["projectkey", "project"],
  repository_url: ["repositoryurl", "repourl", "repository", "repo", "giturl"],
  base_branch: ["basebranch", "branch", "targetbranch"],
};

const SYMBOLS = /[^a-z0-9]/g;

function getTicketField(name: string): TicketField | undefined {
  const plain = name.toLowerCase().replace(SYMBOLS, "");
  return TICKET_FIELDS.find((field) => FIELD_NAMES[field].includes(plain));
}

export function isRepositoryField({ name }: WebhookField): boolean {
  return getTicketField(name) === "repository_url";
}

function getTrigger(nodes: WorkflowNode[]): WorkflowNode | undefined {
  return nodes.find((node) => node.data.type === "trigger");
}

export function hasWebhookTrigger(nodes: WorkflowNode[]): boolean {
  return getTrigger(nodes)?.data.config?.triggerType === "Webhook";
}

/** The fields in the request schema of the workflow's webhook trigger */
export function getWebhookFields(nodes: WorkflowNode[]): WebhookField[] {
  const schema = getTrigger(nodes)?.data.config?.webhookSchema;
  if (typeof schema !== "string" || !schema) {
    return [];
  }
  try {
    const fields: unknown = JSON.parse(schema);
    return Array.isArray(fields) ? fields.filter((field) => field?.name) : [];
  } catch {
    return [];
  }
}

export function getTicketValues(
  ticket: Ticket,
  projectKey: string,
  repository: ProjectRepositoryInfo | undefined
): Record<TicketField, string> {
  return {
    ticket_id: ticket.key,
    ticket_title: ticket.summary,
    ticket_description: ticket.description,
    ticket_url: ticket.url,
    project_key: projectKey,
    repository_url: repository?.url ?? "",
    base_branch: repository?.defaultBranch ?? "",
  };
}

/** What the workflow's fields start with, by field name */
export function getInitialValues(
  fields: WebhookField[],
  ticketValues: Record<TicketField, string>
): Record<string, string> {
  return Object.fromEntries(
    fields.map(({ name }) => {
      const ticketField = getTicketField(name);
      return [name, ticketField ? ticketValues[ticketField] : ""];
    })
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
 * The webhook payload. It always has the ticket values under their own names,
 * and the workflow's fields on top. Empty fields that aren't text are left out.
 */
export function buildPayload(
  fields: WebhookField[],
  values: Record<string, string>,
  ticketValues: Record<TicketField, string>
): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...ticketValues };
  for (const field of fields) {
    const value = values[field.name] ?? "";
    if (value || field.type === "string") {
      payload[field.name] = parseValue(field, value);
    }
  }
  // Runs are matched to their ticket by this value
  payload.ticket_id = ticketValues.ticket_id;
  return payload;
}
