import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { BitbucketCredentials } from "../credentials";

type ListCommitsResult =
  | {
      success: true;
      data: {
        commits: Array<{
          repository: string;
          hash: string;
          message: string;
          author: string;
          date: string;
          url: string;
        }>;
        count: number;
        failedRepositories: Array<{ repository: string; message: string }>;
        limitedRepositories: string[];
      };
    }
  | { success: false; error: { message: string } };

export type ListCommitsCoreInput = {
  workspace?: string;
  repositoryUrl: string;
  baseBranch?: string;
  emptyBranch?: string;
  since?: string;
  until?: string;
  pageLen?: number | string;
};

export type ListCommitsInput = StepInput &
  ListCommitsCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: ListCommitsCoreInput,
  credentials: BitbucketCredentials
): Promise<ListCommitsResult> {
  type Commit = {
    repository: string;
    hash: string;
    message: string;
    author: string;
    date: string;
    url: string;
  };

  type BitbucketCommit = {
    hash: string;
    message: string;
    date: string;
    author: { raw: string; user?: { display_name?: string } };
    links: { html: { href: string } };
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

  const defaultWorkspace =
    input.workspace?.trim() || credentials.BITBUCKET_WORKSPACE || "";
  // One repository, or several separated by commas or new lines, or the JSON
  // list of a "repositories" field. Each one is a URL, "workspace/repository"
  // or just the repository's name.
  const readEntries = (value: string): string[] => {
    if (!value.startsWith("[")) {
      return value.split(/[\s,]+/);
    }
    const items = JSON.parse(value) as Array<string | Record<string, unknown>>;
    return items.map((item) =>
      typeof item === "string"
        ? item
        : String(
            item.repository_url ??
              item.repositoryUrl ??
              item.url ??
              item.fullName ??
              item.repository ??
              item.name ??
              ""
          )
    );
  };
  let entries: string[];
  try {
    entries = readEntries(String(input.repositoryUrl ?? "").trim());
  } catch {
    return {
      success: false,
      error: { message: "Repositories is not a valid JSON list" },
    };
  }
  const repositories = [
    ...new Set(
      entries
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => {
          const path = entry.replace(
            /^(?:https:\/\/)?(?:[^/@]+@)?bitbucket\.org\//i,
            ""
          );
          // A URL of another host is kept, and reported as failed below
          if (path.includes("://")) {
            return path;
          }
          const [first, second] = path.split("/");
          const slug = (second || first).replace(/\.git$/, "");
          return `${second ? first : defaultWorkspace}/${slug}`;
        })
    ),
  ];
  if (repositories.length === 0) {
    return { success: false, error: { message: "Repository is required" } };
  }
  if (repositories.some((repository) => repository.startsWith("/"))) {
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
    : Number.NEGATIVE_INFINITY;
  const until = input.until?.trim()
    ? readTime(input.until, "23:59:59.999")
    : Number.POSITIVE_INFINITY;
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
    const limit = Number(input.pageLen) || 20;
    // With dates, one more is read to know whether the limit left any out
    const hasRange = Number.isFinite(since) || Number.isFinite(until);
    // Bitbucket returns at most 100 commits per page
    params.set("pagelen", String(hasRange ? 100 : Math.min(limit, 100)));

    // HEAD is the repository's main branch
    const branch =
      input.baseBranch || (input.emptyBranch === "main" ? "HEAD" : "");
    const branchPath = branch ? `/${encodeURIComponent(branch)}` : "";
    const listFor = async (
      repository: string
    ): Promise<{
      repository: string;
      items: Commit[];
      isLimited?: boolean;
      error?: string;
    }> => {
      if (repository.includes("://")) {
        return {
          repository,
          items: [],
          error: "Not a Bitbucket Cloud repository",
        };
      }
      try {
        const items: Commit[] = [];
        let next: string | undefined =
          `https://api.bitbucket.org/2.0/repositories/${repository.split("/").map(encodeURIComponent).join("/")}/commits${branchPath}?${params.toString()}`;
        while (next && items.length < limit + (hasRange ? 1 : 0)) {
          const response = await fetch(next, {
            method: "GET",
            headers: {
              Accept: "application/json",
              Authorization: authorization,
            },
          });
          if (!response.ok) {
            const errorData = (await response.json().catch(() => ({}))) as {
              error?: { message?: string };
            };
            return {
              repository,
              items: [],
              error: errorData.error?.message || `HTTP ${response.status}`,
            };
          }

          const body = (await response.json()) as {
            values: BitbucketCommit[];
            next?: string;
          };
          for (const commit of body.values) {
            const time = Date.parse(commit.date);
            if (time >= since && time <= until) {
              items.push({
                repository,
                hash: commit.hash,
                message: commit.message,
                author: commit.author.user?.display_name || commit.author.raw,
                date: commit.date,
                url: commit.links.html.href,
              });
            }
          }
          // Only ever send the token to Bitbucket
          next = body.next?.startsWith("https://api.bitbucket.org/")
            ? body.next
            : undefined;
          // Newest first, but a merged branch can put a few out of order
          if (body.values.every((commit) => Date.parse(commit.date) < since)) {
            next = undefined;
          }
        }
        return {
          repository,
          items: items.slice(0, limit),
          isLimited: hasRange && items.length > limit,
        };
      } catch (error) {
        return { repository, items: [], error: getErrorMessage(error) };
      }
    };

    const results = await Promise.all(repositories.map(listFor));
    const commits = results.flatMap((result) => result.items);
    const failedRepositories = results.flatMap((result) =>
      result.error
        ? [{ repository: result.repository, message: result.error }]
        : []
    );

    const limitedRepositories = results
      .filter((result) => result.isLimited)
      .map((result) => result.repository);

    // Report on the repositories that could be read, unless none could
    if (failedRepositories.length === repositories.length) {
      return {
        success: false,
        error: {
          message:
            failedRepositories.length === 1
              ? failedRepositories[0].message
              : failedRepositories
                  .map(({ repository, message }) => `${repository}: ${message}`)
                  .join("; "),
        },
      };
    }

    return {
      success: true,
      data: {
        commits,
        count: commits.length,
        failedRepositories,
        limitedRepositories,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to list commits: ${getErrorMessage(error)}` },
    };
  }
}

export async function listCommitsStep(
  input: ListCommitsInput
): Promise<ListCommitsResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listCommitsStep.maxRetries = 0;

export const _integrationType = "bitbucket";
