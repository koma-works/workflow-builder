/**
 * The names that webhook fields use for a project, its repositories and its
 * tickets. A project page fills in fields with these names. Action settings
 * use the same names in camel case: projectKey, repositoryUrl, baseBranch.
 */
const PROJECT_FIELDS = [
  "project_key",
  "repository_url",
  "base_branch",
  "repositories",
] as const;

const TICKET_FIELDS = [
  "ticket_id",
  "ticket_title",
  "ticket_description",
  "ticket_url",
  "ticket_source",
] as const;

export type ProjectField =
  | (typeof PROJECT_FIELDS)[number]
  | (typeof TICKET_FIELDS)[number];

const ALL_FIELDS: readonly ProjectField[] = [
  ...PROJECT_FIELDS,
  ...TICKET_FIELDS,
];

// Other names a workflow may use for the same value, without case or symbols
const FIELD_NAMES: Record<ProjectField, string[]> = {
  project_key: ["projectkey", "projectid", "project", "jiraproject"],
  repository_url: [
    "repositoryurl",
    "repourl",
    "repository",
    "repo",
    "giturl",
    "url",
  ],
  base_branch: [
    "basebranch",
    "branch",
    "mainbranch",
    "defaultbranch",
    "targetbranch",
  ],
  repositories: ["repositories", "repos", "repositoryurls"],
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
  // "jira" or "custom"
  ticket_source: ["ticketsource"],
};

const SYMBOLS = /[^a-z0-9]/g;

export function getProjectField(name: string): ProjectField | undefined {
  const plain = name.toLowerCase().replace(SYMBOLS, "");
  return ALL_FIELDS.find((field) => FIELD_NAMES[field].includes(plain));
}

type SchemaField = { name: string };

/** The fields in the request schema of a webhook trigger's configuration */
export function parseWebhookSchema<T extends SchemaField>(
  config: Record<string, unknown> | undefined
): T[] {
  const schema = config?.webhookSchema;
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

/**
 * Fills project fields that the request schema has but the payload lacks, from
 * a payload field that has another name for the same value. This way a caller
 * can keep sending project_id after the workflow renames it to project_key.
 */
export function fillProjectFields(
  config: Record<string, unknown>,
  payload: Record<string, unknown>
): Record<string, unknown> {
  const filled = { ...payload };
  for (const { name } of parseWebhookSchema(config)) {
    const field = getProjectField(name);
    if (
      name in payload ||
      !PROJECT_FIELDS.some((projectField) => projectField === field)
    ) {
      continue;
    }
    const sentName = Object.keys(payload).find(
      (key) => getProjectField(key) === field
    );
    if (sentName) {
      filled[name] = payload[sentName];
    }
  }
  return filled;
}
