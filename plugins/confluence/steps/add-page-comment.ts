import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { ConfluenceCredentials } from "../credentials";

type AddPageCommentResult =
  | {
      success: true;
      data: {
        id: string;
        pageId: string;
        url?: string;
      };
    }
  | { success: false; error: { message: string } };

export type AddPageCommentCoreInput = {
  pageId: string;
  body: string;
  bodyFormat?: string;
};

export type AddPageCommentInput = StepInput &
  AddPageCommentCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: AddPageCommentCoreInput,
  credentials: ConfluenceCredentials
): Promise<AddPageCommentResult> {
  type Comment = {
    id: string;
    pageId: string;
    url?: string;
  };

  const site = credentials.CONFLUENCE_SITE_URL;
  const email = credentials.CONFLUENCE_EMAIL;
  const token = credentials.CONFLUENCE_API_TOKEN;
  if (!(site && email && token)) {
    return {
      success: false,
      error: {
        message:
          "CONFLUENCE_SITE_URL, CONFLUENCE_EMAIL and CONFLUENCE_API_TOKEN must be configured. Please add them in Project Integrations.",
      },
    };
  }

  // Accept "my-team", "my-team.atlassian.net" or a full URL, with or without /wiki
  const trimmed = site
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/wiki$/, "");
  let baseUrl = trimmed;
  if (!trimmed.startsWith("http")) {
    baseUrl = trimmed.includes(".")
      ? `https://${trimmed}`
      : `https://${trimmed}.atlassian.net`;
  }
  const wikiUrl = `${baseUrl}/wiki`;
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Basic ${btoa(`${email}:${token}`)}`,
  };

  const readError = async (response: Response) => {
    const errorData = (await response.json().catch(() => ({}))) as {
      message?: string;
      errors?: { title?: string; detail?: string }[];
    };
    const messages = (errorData.errors ?? [])
      .map((error) => error.detail || error.title)
      .filter(Boolean);
    if (errorData.message) {
      messages.push(errorData.message);
    }
    return messages.join("; ") || `HTTP ${response.status}`;
  };

  // Convert plain text to Confluence storage format (XHTML)
  const textToStorage = (text: string) =>
    text
      .split(/\n{2,}/)
      .filter((paragraph) => paragraph.trim())
      .map(
        (paragraph) =>
          `<p>${paragraph
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .split("\n")
            .join("<br />")}</p>`
      )
      .join("");

  try {
    if (!input.body?.trim()) {
      return { success: false, error: { message: "Comment text is required" } };
    }

    const pageId = input.pageId.trim();
    const value =
      input.bodyFormat === "storage" ? input.body : textToStorage(input.body);

    const response = await fetch(`${wikiUrl}/api/v2/footer-comments`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        pageId,
        body: { representation: "storage", value },
      }),
    });

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const comment = (await response.json()) as {
      id: string;
      _links?: { webui?: string };
    };

    return {
      success: true,
      data: {
        id: comment.id,
        pageId,
        url: comment._links?.webui
          ? `${wikiUrl}${comment._links.webui}`
          : undefined,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to add comment: ${getErrorMessage(error)}` },
    };
  }
}

export async function addPageCommentStep(
  input: AddPageCommentInput
): Promise<AddPageCommentResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
addPageCommentStep.maxRetries = 0;

export const _integrationType = "confluence";
