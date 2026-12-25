import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { BitbucketCredentials } from "../credentials";

type CreateBranchResult =
  | {
      success: true;
      data: { name: string; targetHash: string; url: string };
    }
  | { success: false; error: { message: string } };

export type CreateBranchCoreInput = {
  workspace?: string;
  repositoryUrl: string;
  name: string;
  baseBranch: string;
};

export type CreateBranchInput = StepInput &
  CreateBranchCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: CreateBranchCoreInput,
  credentials: BitbucketCredentials,
): Promise<CreateBranchResult> {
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
    // Resolve the base (branch name, tag or hash) to a commit hash
    const commitResponse = await fetch(
      `${repoUrl}/commit/${encodeURIComponent(input.baseBranch)}`,
      {
        method: "GET",
        headers: { Accept: "application/json", Authorization: authorization },
      },
    );
    if (!commitResponse.ok) {
      return {
        success: false,
        error: {
          message: `Could not find base branch or commit "${input.baseBranch}": ${await readError(commitResponse)}`,
        },
      };
    }
    const commit = (await commitResponse.json()) as { hash: string };

    const response = await fetch(`${repoUrl}/refs/branches`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: authorization,
      },
      body: JSON.stringify({ name: input.name, target: { hash: commit.hash } }),
    });

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const branch = (await response.json()) as {
      name: string;
      target: { hash: string };
      links: { html: { href: string } };
    };

    return {
      success: true,
      data: {
        name: branch.name,
        targetHash: branch.target.hash,
        url: branch.links.html.href,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to create branch: ${getErrorMessage(error)}` },
    };
  }
}

export async function createBranchStep(
  input: CreateBranchInput,
): Promise<CreateBranchResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createBranchStep.maxRetries = 0;

export const _integrationType = "bitbucket";
