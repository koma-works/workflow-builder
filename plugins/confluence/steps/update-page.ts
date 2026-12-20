import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { ConfluenceCredentials } from "../credentials";

type UpdatePageResult =
  | {
      success: true;
      data: {
        id: string;
        title: string;
        version?: number;
        url?: string;
      };
    }
  | { success: false; error: { message: string } };

export type UpdatePageCoreInput = {
  pageId: string;
  title?: string;
  body?: string;
  bodyFormat?: string;
  mode?: string;
  versionMessage?: string;
};

export type UpdatePageInput = StepInput &
  UpdatePageCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: UpdatePageCoreInput,
  credentials: ConfluenceCredentials
): Promise<UpdatePageResult> {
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
    const pageId = input.pageId.trim();
    const pageUrl = `${wikiUrl}/api/v2/pages/${encodeURIComponent(pageId)}`;

    // Updates must send the next version number, so read the page first
    const currentResponse = await fetch(`${pageUrl}?body-format=storage`, {
      method: "GET",
      headers,
    });
    if (!currentResponse.ok) {
      return {
        success: false,
        error: { message: await readError(currentResponse) },
      };
    }
    const current = (await currentResponse.json()) as {
      title: string;
      status?: string;
      version?: { number?: number };
      body?: { storage?: { value?: string } };
    };

    const format = input.bodyFormat || "text";
    const mode = input.mode || "replace";
    const raw = input.body ?? "";
    const existing = current.body?.storage?.value ?? "";

    let body: { representation: string; value: string };
    if (!raw.trim()) {
      // Title-only update keeps the existing content
      body = { representation: "storage", value: existing };
    } else if (format === "wiki") {
      if (mode !== "replace") {
        return {
          success: false,
          error: {
            message:
              "Wiki markup can only replace the page body. Use plain text or storage format to append or prepend.",
          },
        };
      }
      body = { representation: "wiki", value: raw };
    } else {
      const addition = format === "text" ? textToStorage(raw) : raw;
      let value = addition;
      if (mode === "append") {
        value = `${existing}${addition}`;
      } else if (mode === "prepend") {
        value = `${addition}${existing}`;
      }
      body = { representation: "storage", value };
    }

    const version: Record<string, unknown> = {
      number: (current.version?.number ?? 1) + 1,
    };
    if (input.versionMessage?.trim()) {
      version.message = input.versionMessage.trim();
    }

    const response = await fetch(pageUrl, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        id: pageId,
        status: current.status === "draft" ? "draft" : "current",
        title: input.title?.trim() || current.title,
        body,
        version,
      }),
    });

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const page = (await response.json()) as {
      id: string;
      title: string;
      version?: { number?: number };
      _links?: { webui?: string };
    };

    return {
      success: true,
      data: {
        id: page.id,
        title: page.title,
        version: page.version?.number,
        url: page._links?.webui ? `${wikiUrl}${page._links.webui}` : undefined,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to update page: ${getErrorMessage(error)}` },
    };
  }
}

export async function updatePageStep(
  input: UpdatePageInput
): Promise<UpdatePageResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
updatePageStep.maxRetries = 0;

export const _integrationType = "confluence";
