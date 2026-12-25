import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { BitbucketCredentials } from "../credentials";

type AddPullRequestCommentResult =
  | {
      success: true;
      data: {
        id: number;
        content: string;
        author?: string;
        createdOn: string;
        url: string;
      };
    }
  | { success: false; error: { message: string } };

export type AddPullRequestCommentCoreInput = {
  workspace?: string;
  repositoryUrl: string;
  pullRequestId: number | string;
  content: string;
};

export type AddPullRequestCommentInput = StepInput &
  AddPullRequestCommentCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: AddPullRequestCommentCoreInput,
  credentials: BitbucketCredentials
): Promise<AddPullRequestCommentResult> {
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
    const response = await fetch(
      `${repoUrl}/pullrequests/${encodeURIComponent(String(input.pullRequestId))}/comments`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: authorization,
        },
        body: JSON.stringify({ content: { raw: input.content } }),
      }
    );

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const comment = (await response.json()) as {
      id: number;
      content: { raw: string };
      user?: { display_name?: string };
      created_on: string;
      links: { html?: { href: string } };
    };

    return {
      success: true,
      data: {
        id: comment.id,
        content: comment.content.raw,
        author: comment.user?.display_name,
        createdOn: comment.created_on,
        url: comment.links.html?.href ?? "",
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `Failed to add comment: ${getErrorMessage(error)}`,
      },
    };
  }
}

export async function addPullRequestCommentStep(
  input: AddPullRequestCommentInput
): Promise<AddPullRequestCommentResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
addPullRequestCommentStep.maxRetries = 0;

export const _integrationType = "bitbucket";
