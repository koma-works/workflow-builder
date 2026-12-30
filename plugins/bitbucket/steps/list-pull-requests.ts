import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { BitbucketCredentials } from "../credentials";

type ListPullRequestsResult =
  | {
      success: true;
      data: {
        pullRequests: Array<{
          repository: string;
          id: number;
          title: string;
          description?: string;
          state: string;
          author?: string;
          sourceBranch: string;
          destinationBranch: string;
          commentCount?: number;
          createdOn: string;
          updatedOn: string;
          closedOn?: string;
          url: string;
        }>;
        count: number;
        failedRepositories: Array<{ repository: string; message: string }>;
        limitedRepositories: string[];
      };
    }
  | { success: false; error: { message: string } };

export type ListPullRequestsCoreInput = {
  workspace?: string;
  repositoryUrl: string;
  state?: string;
  since?: string;
  until?: string;
  pageLen?: number | string;
};

export type ListPullRequestsInput = StepInput &
  ListPullRequestsCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: ListPullRequestsCoreInput,
  credentials: BitbucketCredentials
): Promise<ListPullRequestsResult> {
  type BitbucketPullRequest = {
    id: number;
    title: string;
    description?: string;
    state: string;
    author?: { display_name?: string };
    source: { branch: { name: string } };
    destination: { branch: { name: string } };
    comment_count?: number;
    created_on: string;
    updated_on: string;
    closed_on?: string | null;
    links: { html: { href: string } };
  };

  type PullRequest = {
    repository: string;
    id: number;
    title: string;
    description?: string;
    state: string;
    author?: string;
    sourceBranch: string;
    destinationBranch: string;
    commentCount?: number;
    createdOn: string;
    updatedOn: string;
    closedOn?: string;
    url: string;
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

  // A day without a time counts as a whole day, in UTC
  const readTime = (value: string | undefined, dayTime: string): number => {
    const text = String(value ?? "").trim();
    return Date.parse(
      /^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T${dayTime}Z` : text
    );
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
      error: { message: "From and To must be dates, such as 2026-01-31" },
    };
  }

  const authorization = credentials.BITBUCKET_EMAIL
    ? `Basic ${btoa(`${credentials.BITBUCKET_EMAIL}:${token}`)}`
    : `Bearer ${token}`;

  const readError = async (response: Response) => {
    const errorData = (await response.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    return errorData.error?.message || `HTTP ${response.status}`;
  };

  try {
    const params = new URLSearchParams();
    const limit = Number(input.pageLen) || 25;
    // With dates, one more is read to know whether the limit left any out
    const hasRange = Number.isFinite(since) || Number.isFinite(until);
    // Bitbucket returns at most 50 pull requests per page
    params.set("pagelen", String(hasRange ? 50 : Math.min(limit, 50)));
    // Not returned by default
    params.set("fields", "+values.closed_on");
    const states =
      input.state === "ALL"
        ? ["OPEN", "MERGED", "DECLINED", "SUPERSEDED"]
        : [input.state || "OPEN"];
    if (hasRange) {
      // Bitbucket ignores the state parameter when there is a query. It can't
      // filter by closing date, but nothing is updated before it is closed.
      const query = [
        `(${states.map((state) => `state = "${state}"`).join(" OR ")})`,
      ];
      if (Number.isFinite(since)) {
        query.push(`updated_on >= ${new Date(since).toISOString()}`);
      }
      params.set("q", query.join(" AND "));
      params.set("sort", "-updated_on");
    } else {
      for (const state of states) {
        params.append("state", state);
      }
    }

    const listFor = async (
      repository: string
    ): Promise<{
      repository: string;
      items: PullRequest[];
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
        const items: PullRequest[] = [];
        let next: string | undefined =
          `https://api.bitbucket.org/2.0/repositories/${repository.split("/").map(encodeURIComponent).join("/")}/pullrequests?${params.toString()}`;
        while (next && items.length < limit + (hasRange ? 1 : 0)) {
          const response = await fetch(next, {
            method: "GET",
            headers: {
              Accept: "application/json",
              Authorization: authorization,
            },
          });
          if (!response.ok) {
            return { repository, items: [], error: await readError(response) };
          }

          const body = (await response.json()) as {
            values: BitbucketPullRequest[];
            next?: string;
          };
          for (const pr of body.values) {
            const time = Date.parse(pr.closed_on ?? pr.updated_on);
            if (time >= since && time <= until) {
              items.push({
                repository,
                id: pr.id,
                title: pr.title,
                description: pr.description,
                state: pr.state,
                author: pr.author?.display_name,
                sourceBranch: pr.source.branch.name,
                destinationBranch: pr.destination.branch.name,
                commentCount: pr.comment_count,
                createdOn: pr.created_on,
                updatedOn: pr.updated_on,
                closedOn: pr.closed_on ?? undefined,
                url: pr.links.html.href,
              });
            }
          }
          // Only ever send the token to Bitbucket
          next = body.next?.startsWith("https://api.bitbucket.org/")
            ? body.next
            : undefined;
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
    const pullRequests = results.flatMap((result) => result.items);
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
        pullRequests,
        count: pullRequests.length,
        failedRepositories,
        limitedRepositories,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `Failed to list pull requests: ${getErrorMessage(error)}`,
      },
    };
  }
}

export async function listPullRequestsStep(
  input: ListPullRequestsInput
): Promise<ListPullRequestsResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listPullRequestsStep.maxRetries = 0;

export const _integrationType = "bitbucket";
