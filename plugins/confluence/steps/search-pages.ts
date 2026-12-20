import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { ConfluenceCredentials } from "../credentials";

type SearchResult = {
  id: string;
  type: string;
  title: string;
  spaceKey?: string;
  spaceName?: string;
  version?: number;
  updatedAt?: string;
  url?: string;
};

type SearchPagesResult =
  | { success: true; data: { results: SearchResult[]; count: number } }
  | { success: false; error: { message: string } };

export type SearchPagesCoreInput = {
  text?: string;
  spaceKey?: string;
  cql?: string;
  limit?: number | string;
};

export type SearchPagesInput = StepInput &
  SearchPagesCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: SearchPagesCoreInput,
  credentials: ConfluenceCredentials
): Promise<SearchPagesResult> {
  type ConfluenceSearchItem = {
    id: string;
    type: string;
    title: string;
    status?: string;
    space?: { key?: string; name?: string };
    version?: { number?: number; when?: string };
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

  try {
    // Build CQL from the simple fields unless a raw query is given
    let cql = input.cql?.trim() ?? "";
    if (!cql) {
      const clauses = ["type = page"];
      if (input.spaceKey?.trim()) {
        clauses.push(`space = "${input.spaceKey.trim().replace(/"/g, '\\"')}"`);
      }
      if (input.text?.trim()) {
        clauses.push(`text ~ "${input.text.trim().replace(/"/g, '\\"')}"`);
      }
      cql = `${clauses.join(" AND ")} ORDER BY lastmodified DESC`;
    }

    const requested = Number(input.limit);
    const limit =
      Number.isFinite(requested) && requested > 0
        ? Math.min(Math.floor(requested), 100)
        : 25;

    const params = new URLSearchParams({
      cql,
      limit: String(limit),
      expand: "space,version",
    });
    const response = await fetch(
      `${wikiUrl}/rest/api/content/search?${params.toString()}`,
      { method: "GET", headers }
    );

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const { results = [] } = (await response.json()) as {
      results?: ConfluenceSearchItem[];
    };
    const mapped = results.map((item) => ({
      id: item.id,
      type: item.type,
      title: item.title,
      spaceKey: item.space?.key,
      spaceName: item.space?.name,
      version: item.version?.number,
      updatedAt: item.version?.when,
      url: item._links?.webui ? `${wikiUrl}${item._links.webui}` : undefined,
    }));

    return { success: true, data: { results: mapped, count: mapped.length } };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to search pages: ${getErrorMessage(error)}` },
    };
  }
}

export async function searchPagesStep(
  input: SearchPagesInput
): Promise<SearchPagesResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}

export const _integrationType = "confluence";
