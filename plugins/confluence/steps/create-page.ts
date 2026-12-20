import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { ConfluenceCredentials } from "../credentials";

type CreatePageResult =
  | {
      success: true;
      data: {
        id: string;
        title: string;
        spaceId: string;
        version?: number;
        url?: string;
      };
    }
  | { success: false; error: { message: string } };

export type CreatePageCoreInput = {
  spaceKey: string;
  title: string;
  body?: string;
  bodyFormat?: string;
  parentId?: string;
  status?: string;
};

export type CreatePageInput = StepInput &
  CreatePageCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: CreatePageCoreInput,
  credentials: ConfluenceCredentials
): Promise<CreatePageResult> {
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
    // v2 pages need the numeric space ID, so resolve it from the key
    const spaceKey = input.spaceKey.trim();
    const spaceResponse = await fetch(
      `${wikiUrl}/api/v2/spaces?keys=${encodeURIComponent(spaceKey)}&limit=1`,
      { method: "GET", headers }
    );
    if (!spaceResponse.ok) {
      return {
        success: false,
        error: { message: await readError(spaceResponse) },
      };
    }
    const { results: spaces = [] } = (await spaceResponse.json()) as {
      results?: { id: string }[];
    };
    const spaceId = spaces[0]?.id;
    if (!spaceId) {
      return {
        success: false,
        error: { message: `Space "${spaceKey}" was not found` },
      };
    }

    const format = input.bodyFormat || "text";
    const raw = input.body ?? "";
    const body =
      format === "text"
        ? { representation: "storage", value: textToStorage(raw) }
        : { representation: format, value: raw };

    const payload: Record<string, unknown> = {
      spaceId,
      status: input.status === "draft" ? "draft" : "current",
      title: input.title,
      body,
    };
    if (input.parentId?.trim()) {
      payload.parentId = input.parentId.trim();
    }

    const response = await fetch(`${wikiUrl}/api/v2/pages`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const page = (await response.json()) as {
      id: string;
      title: string;
      spaceId: string;
      version?: { number?: number };
      _links?: { webui?: string };
    };

    return {
      success: true,
      data: {
        id: page.id,
        title: page.title,
        spaceId: page.spaceId,
        version: page.version?.number,
        url: page._links?.webui ? `${wikiUrl}${page._links.webui}` : undefined,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to create page: ${getErrorMessage(error)}` },
    };
  }
}

export async function createPageStep(
  input: CreatePageInput
): Promise<CreatePageResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createPageStep.maxRetries = 0;

export const _integrationType = "confluence";
