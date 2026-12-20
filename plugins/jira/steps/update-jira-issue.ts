import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { JiraCredentials } from "../credentials";

type UpdateJiraIssueResult =
  | {
      success: true;
      data: {
        key: string;
        updatedFields: string[];
        url: string;
      };
    }
  | { success: false; error: { message: string } };

export type UpdateJiraIssueCoreInput = {
  issueKey: string;
  summary?: string;
  description?: string;
  priority?: string;
  assigneeAccountId?: string;
  labels?: string;
};

export type UpdateJiraIssueInput = StepInput &
  UpdateJiraIssueCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: UpdateJiraIssueCoreInput,
  credentials: JiraCredentials
): Promise<UpdateJiraIssueResult> {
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
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Basic ${btoa(`${email}:${token}`)}`,
  };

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
    const fields: Record<string, unknown> = {};

    if (input.summary?.trim()) {
      fields.summary = input.summary;
    }
    if (input.description?.trim()) {
      fields.description = toAdf(input.description);
    }
    if (input.priority?.trim()) {
      fields.priority = { name: input.priority.trim() };
    }
    if (input.assigneeAccountId?.trim()) {
      // "unassigned" clears the assignee
      fields.assignee =
        input.assigneeAccountId.trim().toLowerCase() === "unassigned"
          ? null
          : { accountId: input.assigneeAccountId.trim() };
    }
    if (input.labels?.trim()) {
      fields.labels = input.labels
        .split(",")
        .map((label) => label.trim().replace(/\s+/g, "-"))
        .filter(Boolean);
    }

    const updatedFields = Object.keys(fields);
    if (updatedFields.length === 0) {
      return {
        success: false,
        error: { message: "Provide at least one field to update" },
      };
    }

    const issueKey = input.issueKey.trim();
    const response = await fetch(
      `${baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}`,
      {
        method: "PUT",
        headers,
        body: JSON.stringify({ fields }),
      }
    );

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    return {
      success: true,
      data: {
        key: issueKey,
        updatedFields,
        url: `${baseUrl}/browse/${issueKey}`,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to update issue: ${getErrorMessage(error)}` },
    };
  }
}

export async function updateJiraIssueStep(
  input: UpdateJiraIssueInput
): Promise<UpdateJiraIssueResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateJiraIssueStep.maxRetries = 0;

export const _integrationType = "jira";
