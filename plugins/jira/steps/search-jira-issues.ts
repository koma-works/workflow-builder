import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { JiraCredentials } from "../credentials";

type SearchJiraIssuesResult =
  | {
      success: true;
      data: {
        issues: Array<{
          id: string;
          key: string;
          summary: string;
          description: string;
          status?: string;
          statusCategory?: string;
          resolution?: string;
          issueType?: string;
          priority?: string;
          assignee?: string;
          assigneeAccountId?: string;
          reporter?: string;
          projectKey?: string;
          parentKey?: string;
          labels: string[];
          created?: string;
          updated?: string;
          url: string;
        }>;
        count: number;
        nextPageToken?: string;
      };
    }
  | { success: false; error: { message: string } };

export type SearchJiraIssuesCoreInput = {
  jql: string;
  maxResults?: number | string;
  nextPageToken?: string;
};

export type SearchJiraIssuesInput = StepInput &
  SearchJiraIssuesCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: SearchJiraIssuesCoreInput,
  credentials: JiraCredentials
): Promise<SearchJiraIssuesResult> {
  type AdfNode = {
    type?: string;
    text?: string;
    attrs?: { text?: string };
    content?: AdfNode[];
  };

  type JiraIssue = {
    id: string;
    key: string;
    fields: {
      summary?: string;
      description?: AdfNode | null;
      status?: { name?: string; statusCategory?: { name?: string } };
      resolution?: { name?: string } | null;
      issuetype?: { name?: string };
      priority?: { name?: string } | null;
      assignee?: { accountId?: string; displayName?: string } | null;
      reporter?: { accountId?: string; displayName?: string } | null;
      project?: { key?: string; name?: string };
      parent?: { key?: string } | null;
      labels?: string[];
      created?: string;
      updated?: string;
    };
  };

  type Issue = {
    id: string;
    key: string;
    summary: string;
    description: string;
    status?: string;
    statusCategory?: string;
    resolution?: string;
    issueType?: string;
    priority?: string;
    assignee?: string;
    assigneeAccountId?: string;
    reporter?: string;
    projectKey?: string;
    parentKey?: string;
    labels: string[];
    created?: string;
    updated?: string;
    url: string;
  };

  const site = credentials.JIRA_SITE_URL;
  const email = credentials.JIRA_EMAIL;
  const token = credentials.JIRA_API_TOKEN;
  if (!(site && email && token)) {
    return {
      success: false,
      error: {
        message:
          "JIRA_SITE_URL, JIRA_EMAIL and JIRA_API_TOKEN must be configured. Please add them in Project Integrations.",
      },
    };
  }

  const trimmed = site.trim().replace(/\/+$/, "");
  let baseUrl = trimmed;
  if (!trimmed.startsWith("http")) {
    baseUrl = trimmed.includes(".")
      ? `https://${trimmed}`
      : `https://${trimmed}.atlassian.net`;
  }

  const readError = async (response: Response) => {
    const errorData = (await response.json().catch(() => ({}))) as {
      errorMessages?: string[];
      errors?: Record<string, string>;
    };
    const messages = [
      ...(errorData.errorMessages ?? []),
      ...Object.entries(errorData.errors ?? {}).map(
        ([field, message]) => `${field}: ${message}`
      ),
    ];
    return messages.join("; ") || `HTTP ${response.status}`;
  };

  // Flatten Atlassian Document Format into plain text
  const blockTypes = new Set([
    "paragraph",
    "heading",
    "listItem",
    "codeBlock",
    "blockquote",
    "rule",
    "tableRow",
  ]);
  const adfToText = (node?: AdfNode | null): string => {
    if (!node) {
      return "";
    }
    if (node.type === "text") {
      return node.text ?? "";
    }
    if (node.type === "hardBreak") {
      return "\n";
    }
    if (node.type === "mention" || node.type === "emoji") {
      return node.attrs?.text ?? "";
    }
    const inner = (node.content ?? []).map(adfToText).join("");
    return blockTypes.has(node.type ?? "") ? `${inner}\n` : inner;
  };

  const toIssue = (issue: JiraIssue): Issue => {
    const { fields } = issue;
    return {
      id: issue.id,
      key: issue.key,
      summary: fields.summary ?? "",
      description: adfToText(fields.description).trim(),
      status: fields.status?.name,
      statusCategory: fields.status?.statusCategory?.name,
      resolution: fields.resolution?.name,
      issueType: fields.issuetype?.name,
      priority: fields.priority?.name,
      assignee: fields.assignee?.displayName,
      assigneeAccountId: fields.assignee?.accountId,
      reporter: fields.reporter?.displayName,
      projectKey: fields.project?.key,
      parentKey: fields.parent?.key,
      labels: fields.labels ?? [],
      created: fields.created,
      updated: fields.updated,
      url: `${baseUrl}/browse/${issue.key}`,
    };
  };

  try {
    const requested = Number(input.maxResults);
    const maxResults =
      Number.isFinite(requested) && requested > 0
        ? Math.min(Math.floor(requested), 500)
        : 25;

    const payload: Record<string, unknown> = {
      jql: input.jql,
      fields: [
        "summary",
        "description",
        "status",
        "resolution",
        "issuetype",
        "priority",
        "assignee",
        "reporter",
        "project",
        "parent",
        "labels",
        "created",
        "updated",
      ],
    };
    if (input.nextPageToken?.trim()) {
      payload.nextPageToken = input.nextPageToken.trim();
    }

    const issues: Issue[] = [];
    let nextPageToken: string | undefined;
    do {
      // Jira returns at most 100 issues per page.
      // The enhanced search endpoint replaced /rest/api/3/search in 2025
      const response = await fetch(`${baseUrl}/rest/api/3/search/jql`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${btoa(`${email}:${token}`)}`,
        },
        body: JSON.stringify({
          ...payload,
          maxResults: Math.min(maxResults - issues.length, 100),
          ...(nextPageToken ? { nextPageToken } : {}),
        }),
      });

      if (!response.ok) {
        return { success: false, error: { message: await readError(response) } };
      }

      const result = (await response.json()) as {
        issues?: JiraIssue[];
        nextPageToken?: string;
      };
      const page = (result.issues ?? []).map(toIssue);
      issues.push(...page);
      nextPageToken = page.length > 0 ? result.nextPageToken : undefined;
    } while (nextPageToken && issues.length < maxResults);

    return {
      success: true,
      data: { issues, count: issues.length, nextPageToken },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to search issues: ${getErrorMessage(error)}` },
    };
  }
}

export async function searchJiraIssuesStep(
  input: SearchJiraIssuesInput
): Promise<SearchJiraIssuesResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}

export const _integrationType = "jira";
