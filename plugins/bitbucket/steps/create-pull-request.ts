import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { BitbucketCredentials } from "../credentials";

type CreatePullRequestResult =
  | {
      success: true;
      data: {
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
    }
  | { success: false; error: { message: string } };

export type CreatePullRequestCoreInput = {
  workspace?: string;
  repositoryUrl: string;
  title: string;
  sourceBranch: string;
  baseBranch?: string;
  description?: string;
  reviewers?: string;
  closeSourceBranch?: string;
};

export type CreatePullRequestInput = StepInput &
  CreatePullRequestCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: CreatePullRequestCoreInput,
  credentials: BitbucketCredentials
): Promise<CreatePullRequestResult> {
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

  // A repository URL, "workspace/repository" or just the repository's name
  const [first, second] = String(input.repositoryUrl ?? "")
    .trim()
    .replace(/^(?:https:\/\/)?(?:[^/@]+@)?bitbucket\.org\//i, "")
    .split("/");
  const repoSlug = (second || first).replace(/\.git$/, "");
  if (!repoSlug || /[:?#]/.test(first)) {
    return {
      success: false,
      error: {
        message:
          "Repository must be a Bitbucket Cloud URL, for example https://bitbucket.org/workspace/repository, or a repository name",
      },
    };
  }
  const workspace = second
    ? first
    : input.workspace || credentials.BITBUCKET_WORKSPACE;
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
  const repoUrl = `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(workspace)}/${encodeURIComponent(repoSlug)}`;

  const readError = async (response: Response) => {
    const errorData = (await response.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    return errorData.error?.message || `HTTP ${response.status}`;
  };

  try {
    const reviewers = (input.reviewers || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) =>
        value.startsWith("{") ? { uuid: value } : { account_id: value }
      );

    const payload: Record<string, unknown> = {
      title: input.title,
      description: input.description || "",
      source: { branch: { name: input.sourceBranch } },
      close_source_branch: input.closeSourceBranch === "true",
      reviewers,
    };

    // Without a base branch Bitbucket uses the repository's main branch
    if (input.baseBranch) {
      payload.destination = { branch: { name: input.baseBranch } };
    }

    const response = await fetch(`${repoUrl}/pullrequests`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: authorization,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const pr = (await response.json()) as BitbucketPullRequest;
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

    return { success: true, data: pullRequest };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `Failed to create pull request: ${getErrorMessage(error)}`,
      },
    };
  }
}

export async function createPullRequestStep(
  input: CreatePullRequestInput
): Promise<CreatePullRequestResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createPullRequestStep.maxRetries = 0;

export const _integrationType = "bitbucket";
