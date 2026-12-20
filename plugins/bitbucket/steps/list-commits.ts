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
          hash: string;
          message: string;
          author: string;
          date: string;
          url: string;
        }>;
        count: number;
      };
    }
  | { success: false; error: { message: string } };

export type ListCommitsCoreInput = {
  workspace?: string;
  repoSlug: string;
  branch?: string;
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

  try {
    const params = new URLSearchParams();
    params.set("pagelen", String(Number(input.pageLen) || 20));

    const branchPath = input.branch
      ? `/${encodeURIComponent(input.branch)}`
      : "";
    const response = await fetch(
      `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(workspace)}/${encodeURIComponent(input.repoSlug)}/commits${branchPath}?${params.toString()}`,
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

    const body = (await response.json()) as { values: BitbucketCommit[] };
    const commits = body.values.map((commit) => ({
      hash: commit.hash,
      message: commit.message,
      author: commit.author.user?.display_name || commit.author.raw,
      date: commit.date,
      url: commit.links.html.href,
    }));

    return { success: true, data: { commits, count: commits.length } };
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
