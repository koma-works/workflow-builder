import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { ConfluenceCredentials } from "../credentials";

type GetPageResult =
  | {
      success: true;
      data: {
        id: string;
        title: string;
        status?: string;
        spaceId?: string;
        parentId?: string;
        version?: number;
        updatedAt?: string;
        body: string;
        text: string;
        url?: string;
      };
    }
  | { success: false; error: { message: string } };

export type GetPageCoreInput = {
  pageId: string;
};

export type GetPageInput = StepInput &
  GetPageCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: GetPageCoreInput,
  credentials: ConfluenceCredentials
): Promise<GetPageResult> {
  type ConfluencePage = {
    id: string;
    title: string;
    status?: string;
    spaceId?: string;
    parentId?: string;
    version?: { number?: number; createdAt?: string };
    body?: { storage?: { value?: string } };
    _links?: { webui?: string };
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

  // Turn storage format into readable plain text
  const storageToText = (html: string) =>
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|h[1-6]|li|tr|div|blockquote|pre)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

  try {
    const response = await fetch(
      `${wikiUrl}/api/v2/pages/${encodeURIComponent(input.pageId.trim())}?body-format=storage`,
      { method: "GET", headers }
    );

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const page = (await response.json()) as ConfluencePage;
    const body = page.body?.storage?.value ?? "";

    return {
      success: true,
      data: {
        id: page.id,
        title: page.title,
        status: page.status,
        spaceId: page.spaceId,
        parentId: page.parentId,
        version: page.version?.number,
        updatedAt: page.version?.createdAt,
        body,
        text: storageToText(body),
        url: page._links?.webui ? `${wikiUrl}${page._links.webui}` : undefined,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to get page: ${getErrorMessage(error)}` },
    };
  }
}

export async function getPageStep(input: GetPageInput): Promise<GetPageResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}

export const _integrationType = "confluence";
