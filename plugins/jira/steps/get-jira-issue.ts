import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { JiraCredentials } from "../credentials";

type GetJiraIssueResult =
  | {
      success: true;
      data: {
        id: string;
        key: string;
        summary: string;
        description: string;
        status?: string;
        statusCategory?: string;
        issueType?: string;
        priority?: string;
        assignee?: string;
        assigneeAccountId?: string;
        reporter?: string;
        projectKey?: string;
        projectName?: string;
        parentKey?: string;
        labels: string[];
        created?: string;
        updated?: string;
        comments: any[];
        url: string;
        hasLabels?: boolean;
      };
    }
  | { success: false; error: { message: string } };

export type GetJiraIssueCoreInput = {
  issueKey: string;
  requiredLabels?: string | null;
};

export type GetJiraIssueInput = StepInput &
  GetJiraIssueCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: GetJiraIssueCoreInput,
  credentials: JiraCredentials
): Promise<GetJiraIssueResult> {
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

  try {
    const response = await fetch(
      `${baseUrl}/rest/api/3/issue/${encodeURIComponent(input.issueKey.trim())}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Basic ${btoa(`${email}:${token}`)}`,
        },
      }
    );

    
    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const commentsResponse = await fetch(
      `${baseUrl}/rest/api/3/issue/${encodeURIComponent(input.issueKey.trim())}/comment`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Basic ${btoa(`${email}:${token}`)}`,
        },
      }
    );

    const issue = (await response.json()) as JiraIssue;
    const comments = await commentsResponse.json()
    const { fields } = issue;

    // Without required labels, every ticket passes
    const requiredLabels = (input.requiredLabels ?? "")
      .split(",")
      .map((label) => label.trim())
      .filter(Boolean);
    const hasLabels = requiredLabels.every((label) =>
      (fields.labels ?? []).includes(label)
    );

    return {
      success: true,
      data: {
        id: issue.id,
        key: issue.key,
        summary: fields.summary ?? "",
        description: adfToText(fields.description).trim(),
        status: fields.status?.name,
        statusCategory: fields.status?.statusCategory?.name,
        issueType: fields.issuetype?.name,
        priority: fields.priority?.name,
        assignee: fields.assignee?.displayName,
        assigneeAccountId: fields.assignee?.accountId,
        reporter: fields.reporter?.displayName,
        projectKey: fields.project?.key,
        projectName: fields.project?.name,
        parentKey: fields.parent?.key,
        labels: fields.labels ?? [],
        created: fields.created,
        updated: fields.updated,
        comments: comments,
        url: `${baseUrl}/browse/${issue.key}`,
        hasLabels: hasLabels,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to get issue: ${getErrorMessage(error)}` },
    };
  }
}

export async function getJiraIssueStep(
  input: GetJiraIssueInput
): Promise<GetJiraIssueResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}

export const _integrationType = "jira";
