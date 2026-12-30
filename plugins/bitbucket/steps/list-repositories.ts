import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { BitbucketCredentials } from "../credentials";

type ListRepositoriesResult =
  | {
      success: true;
      data: {
        repositories: Array<{
          uuid: string;
          slug: string;
          name: string;
          fullName: string;
          description?: string;
          isPrivate: boolean;
          mainBranch?: string;
          url: string;
          repositoryUrl: string;
          baseBranch?: string;
          updatedOn: string;
        }>;
        count: number;
      };
    }
  | { success: false; error: { message: string } };

export type ListRepositoriesCoreInput = {
  workspace?: string;
  query?: string;
  since?: string;
  until?: string;
  pageLen?: number | string;
};

export type ListRepositoriesInput = StepInput &
  ListRepositoriesCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: ListRepositoriesCoreInput,
  credentials: BitbucketCredentials
): Promise<ListRepositoriesResult> {
  type BitbucketRepository = {
    uuid: string;
    slug: string;
    name: string;
    full_name: string;
    description?: string;
    is_private: boolean;
    mainbranch?: { name: string } | null;
    links: { html: { href: string } };
    updated_on: string;
  };

  const token = credentials.BITBUCKET_API_TOKEN;
  if (!token) {
    return {
      success: false,
      error: {
        message:
          "BITBUCKET_API_TOKEN is not configured. Please add it in Project Integrations.",
      },
    };
  }

  const workspace = input.workspace || credentials.BITBUCKET_WORKSPACE;
  if (!workspace) {
    return {
      success: false,
      error: {
        message:
          "Workspace is required. Set it on the step or as the default workspace in the integration.",
      },
    };
  }

  // A date, "today", "yesterday", or a time back from now, such as "24h",
  // "week" (7 days), "month" (30 days) or "last 3 days". A day without a time
  // counts as a whole day, in UTC.
  const readTime = (value: string | undefined, dayTime: string): number => {
    const hour = 60 * 60 * 1000;
    let text = String(value ?? "")
      .trim()
      .toLowerCase();
    const back = text.match(
      /^(?:(?:the )?(?:last|past) )?(\d+)? ?(h|hours?|d|days?|w|weeks?|months?)(?: ago)?$/
    );
    if (back && (back[1] || back[2].length > 1)) {
      const hours = { h: 1, d: 24, w: 24 * 7, m: 24 * 30 }[back[2][0]] ?? 0;
      return Date.now() - Number(back[1] ?? 1) * hours * hour;
    }
    if (text === "today" || text === "yesterday") {
      const daysBack = text === "today" ? 0 : 1;
      text = new Date(Date.now() - daysBack * 24 * hour)
        .toISOString()
        .slice(0, 10);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      return Date.parse(`${text}T${dayTime}Z`);
    }
    // Without a year, Date.parse guesses one instead of failing
    return /\d{4}/.test(text) ? Date.parse(text) : Number.NaN;
  };
  const since = input.since?.trim()
    ? readTime(input.since, "00:00:00.000")
    : undefined;
  const until = input.until?.trim()
    ? readTime(input.until, "23:59:59.999")
    : undefined;
  if (Number.isNaN(since) || Number.isNaN(until)) {
    return {
      success: false,
      error: {
        message:
          "Updated From and Updated To must be a date such as 2026-01-31, or today, yesterday, 24h, 7 days, week or month",
      },
    };
  }

  const authorization = credentials.BITBUCKET_EMAIL
    ? `Basic ${btoa(`${credentials.BITBUCKET_EMAIL}:${token}`)}`
    : `Bearer ${token}`;

  try {
    const params = new URLSearchParams();
    params.set("pagelen", String(Number(input.pageLen) || 25));
    params.set("sort", "-updated_on");
    const filters: string[] = [];
    if (input.query) {
      filters.push(`name ~ "${input.query.replaceAll('"', "")}"`);
    }
    if (since !== undefined) {
      filters.push(`updated_on >= ${new Date(since).toISOString()}`);
    }
    if (until !== undefined) {
      filters.push(`updated_on <= ${new Date(until).toISOString()}`);
    }
    if (filters.length > 0) {
      params.set("q", filters.join(" AND "));
    }

    const response = await fetch(
      `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(workspace)}?${params.toString()}`,
      {
        method: "GET",
        headers: { Accept: "application/json", Authorization: authorization },
      }
    );

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      return {
        success: false,
        error: {
          message: errorData.error?.message || `HTTP ${response.status}`,
        },
      };
    }

    const body = (await response.json()) as { values: BitbucketRepository[] };
    const repositories = body.values.map((repo) => ({
      uuid: repo.uuid,
      slug: repo.slug,
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description,
      isPrivate: repo.is_private,
      mainBranch: repo.mainbranch?.name,
      url: repo.links.html.href,
      // The names that other actions use for these values
      repositoryUrl: repo.links.html.href,
      baseBranch: repo.mainbranch?.name,
      updatedOn: repo.updated_on,
    }));

    return {
      success: true,
      data: { repositories, count: repositories.length },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `Failed to list repositories: ${getErrorMessage(error)}`,
      },
    };
  }
}

export async function listRepositoriesStep(
  input: ListRepositoriesInput
): Promise<ListRepositoriesResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listRepositoriesStep.maxRetries = 0;

export const _integrationType = "bitbucket";
