import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { JiraCredentials } from "../credentials";

type TransitionJiraIssueResult =
  | {
      success: true;
      data: {
        key: string;
        transitionId: string;
        transitionName: string;
        status?: string;
        url: string;
      };
    }
  | { success: false; error: { message: string } };

export type TransitionJiraIssueCoreInput = {
  issueKey: string;
  transition: string;
  comment?: string;
};

export type TransitionJiraIssueInput = StepInput &
  TransitionJiraIssueCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: TransitionJiraIssueCoreInput,
  credentials: JiraCredentials
): Promise<TransitionJiraIssueResult> {
  type JiraTransition = {
    id: string;
    name: string;
    to?: { name?: string };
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
    const issueKey = input.issueKey.trim();
    const wanted = input.transition?.trim().toLowerCase();
    if (!wanted) {
      return {
        success: false,
        error: { message: "Transition name, status or ID is required" },
      };
    }

    const issueUrl = `${baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}`;
    const listResponse = await fetch(`${issueUrl}/transitions`, {
      method: "GET",
      headers,
    });
    if (!listResponse.ok) {
      return {
        success: false,
        error: { message: await readError(listResponse) },
      };
    }

    const { transitions = [] } = (await listResponse.json()) as {
      transitions?: JiraTransition[];
    };

    // Match by ID, then transition name, then target status name
    const match =
      transitions.find((t) => t.id === wanted) ??
      transitions.find((t) => t.name.toLowerCase() === wanted) ??
      transitions.find((t) => t.to?.name?.toLowerCase() === wanted);

    if (!match) {
      const available = transitions
        .map((t) => `${t.name}${t.to?.name ? ` (to ${t.to.name})` : ""}`)
        .join(", ");
      return {
        success: false,
        error: {
          message: `No transition "${input.transition}" for ${issueKey}. Available: ${available || "none"}`,
        },
      };
    }

    const payload: Record<string, unknown> = {
      transition: { id: match.id },
    };
    if (input.comment?.trim()) {
      payload.update = {
        comment: [{ add: { body: toAdf(input.comment) } }],
      };
    }

    const response = await fetch(`${issueUrl}/transitions`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    return {
      success: true,
      data: {
        key: issueKey,
        transitionId: match.id,
        transitionName: match.name,
        status: match.to?.name,
        url: `${baseUrl}/browse/${issueKey}`,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `Failed to transition issue: ${getErrorMessage(error)}`,
      },
    };
  }
}

export async function transitionJiraIssueStep(
  input: TransitionJiraIssueInput
): Promise<TransitionJiraIssueResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
transitionJiraIssueStep.maxRetries = 0;

export const _integrationType = "jira";
