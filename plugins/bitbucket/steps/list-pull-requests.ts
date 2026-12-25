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
          url: string;
        }>;
        count: number;
        failedRepositories: Array<{ repository: string; message: string }>;
      };
    }
  | { success: false; error: { message: string } };

export type ListPullRequestsCoreInput = {
  workspace?: string;
  repositoryUrl: string;
  state?: string;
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
    params.set("pagelen", String(Number(input.pageLen) || 25));
    if (input.state && input.state !== "ALL") {
      params.set("state", input.state);
    } else if (input.state === "ALL") {
      for (const state of ["OPEN", "MERGED", "DECLINED", "SUPERSEDED"]) {
        params.append("state", state);
      }
    }

    const listFor = async (
      repository: string
    ): Promise<{
      repository: string;
      items: PullRequest[];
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
        const response = await fetch(
          `https://api.bitbucket.org/2.0/repositories/${repository.split("/").map(encodeURIComponent).join("/")}/pullrequests?${params.toString()}`,
          {
            method: "GET",
            headers: {
              Accept: "application/json",
              Authorization: authorization,
            },
          }
        );
        if (!response.ok) {
          return { repository, items: [], error: await readError(response) };
        }

        const body = (await response.json()) as {
          values: BitbucketPullRequest[];
        };
        const items = body.values.map((pr) => ({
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
          url: pr.links.html.href,
        }));
        return { repository, items };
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
