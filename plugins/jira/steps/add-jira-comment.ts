import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { JiraCredentials } from "../credentials";

type AddJiraCommentResult =
  | {
      success: true;
      data: {
        id: string;
        issueKey: string;
        author?: string;
        created?: string;
        url: string;
      };
    }
  | { success: false; error: { message: string } };

export type AddJiraCommentCoreInput = {
  issueKey: string;
  body: string;
};

export type AddJiraCommentInput = StepInput &
  AddJiraCommentCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: AddJiraCommentCoreInput,
  credentials: JiraCredentials
): Promise<AddJiraCommentResult> {
  type Comment = {
    id: string;
    issueKey: string;
    author?: string;
    created?: string;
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
    if (!input.body?.trim()) {
      return { success: false, error: { message: "Comment text is required" } };
    }

    const issueKey = input.issueKey.trim();
    const response = await fetch(
      `${baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ body: toAdf(input.body) }),
      }
    );

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const comment = (await response.json()) as {
      id: string;
      author?: { displayName?: string };
      created?: string;
    };

    return {
      success: true,
      data: {
        id: comment.id,
        issueKey,
        author: comment.author?.displayName,
        created: comment.created,
        url: `${baseUrl}/browse/${issueKey}?focusedCommentId=${comment.id}`,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to add comment: ${getErrorMessage(error)}` },
    };
  }
}

export async function addJiraCommentStep(
  input: AddJiraCommentInput
): Promise<AddJiraCommentResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
addJiraCommentStep.maxRetries = 0;

export const _integrationType = "jira";
