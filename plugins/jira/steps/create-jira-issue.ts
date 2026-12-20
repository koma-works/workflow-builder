import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { JiraCredentials } from "../credentials";

type CreateJiraIssueResult =
  | {
      success: true;
      data: {
        id: string;
        key: string;
        url: string;
      };
    }
  | { success: false; error: { message: string } };

export type CreateJiraIssueCoreInput = {
  projectKey: string;
  issueType?: string;
  summary: string;
  description?: string;
  priority?: string;
  assigneeAccountId?: string;
  labels?: string;
  parentKey?: string;
};

export type CreateJiraIssueInput = StepInput &
  CreateJiraIssueCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: CreateJiraIssueCoreInput,
  credentials: JiraCredentials
): Promise<CreateJiraIssueResult> {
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

  // Jira Cloud v3 expects Atlassian Document Format for rich text fields
  const toAdf = (text: string) => ({
    type: "doc",
    version: 1,
    content: text
      .split(/\n{2,}/)
      .filter((paragraph) => paragraph.trim())
      .map((paragraph) => ({
        type: "paragraph",
        content: paragraph.split("\n").flatMap((line, index) => {
          const nodes: Record<string, unknown>[] = [];
          if (index > 0) {
            nodes.push({ type: "hardBreak" });
          }
          if (line) {
            nodes.push({ type: "text", text: line });
          }
          return nodes;
        }),
      })),
  });

  try {
    const fields: Record<string, unknown> = {
      project: { key: input.projectKey.trim() },
      issuetype: { name: input.issueType?.trim() || "Task" },
      summary: input.summary,
    };

    if (input.description?.trim()) {
      fields.description = toAdf(input.description);
    }
    if (input.priority?.trim()) {
      fields.priority = { name: input.priority.trim() };
    }
    if (input.assigneeAccountId?.trim()) {
      fields.assignee = { accountId: input.assigneeAccountId.trim() };
    }
    if (input.parentKey?.trim()) {
      fields.parent = { key: input.parentKey.trim() };
    }
    const labels = (input.labels || "")
      .split(",")
      .map((label) => label.trim().replace(/\s+/g, "-"))
      .filter(Boolean);
    if (labels.length > 0) {
      fields.labels = labels;
    }

    const response = await fetch(`${baseUrl}/rest/api/3/issue`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Basic ${btoa(`${email}:${token}`)}`,
      },
      body: JSON.stringify({ fields }),
    });

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const created = (await response.json()) as { id: string; key: string };
    return {
      success: true,
      data: {
        id: created.id,
        key: created.key,
        url: `${baseUrl}/browse/${created.key}`,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to create issue: ${getErrorMessage(error)}` },
    };
  }
}

export async function createJiraIssueStep(
  input: CreateJiraIssueInput
): Promise<CreateJiraIssueResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createJiraIssueStep.maxRetries = 0;

export const _integrationType = "jira";
