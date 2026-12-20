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
      };
    }
  | { success: false; error: { message: string } };

export type ListPullRequestsCoreInput = {
  workspace?: string;
  repoSlug: string;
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

  const authorization = credentials.BITBUCKET_EMAIL
    ? `Basic ${btoa(`${credentials.BITBUCKET_EMAIL}:${token}`)}`
    : `Bearer ${token}`;
  const repoUrl = `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(workspace)}/${encodeURIComponent(input.repoSlug)}`;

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

    const response = await fetch(
      `${repoUrl}/pullrequests?${params.toString()}`,
      {
        method: "GET",
        headers: { Accept: "application/json", Authorization: authorization },
      }
    );

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const body = (await response.json()) as { values: BitbucketPullRequest[] };
    const pullRequests = body.values.map((pr) => {
      const pullRequest: PullRequest = {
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
      };
      return pullRequest;
    });

    return {
      success: true,
      data: { pullRequests, count: pullRequests.length },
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
