import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { BitbucketCredentials } from "../credentials";

type GetFileContentResult =
  | {
      success: true;
      data: { path: string; ref: string; content: string; size: number };
    }
  | { success: false; error: { message: string } };

export type GetFileContentCoreInput = {
  workspace?: string;
  repoSlug: string;
  path: string;
  ref?: string;
};

export type GetFileContentInput = StepInput &
  GetFileContentCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: GetFileContentCoreInput,
  credentials: BitbucketCredentials,
): Promise<GetFileContentResult> {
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
    let ref = input.ref;

    // Default to the repository's main branch
    if (!ref) {
      const repoResponse = await fetch(repoUrl, {
        method: "GET",
        headers: { Accept: "application/json", Authorization: authorization },
      });
      if (!repoResponse.ok) {
        return {
          success: false,
          error: { message: await readError(repoResponse) },
        };
      }
      const repo = (await repoResponse.json()) as {
        mainbranch?: { name: string } | null;
      };
      ref = repo.mainbranch?.name || "main";
    }

    const filePath = input.path
      .replace(/^\/+/, "")
      .split("/")
      .map(encodeURIComponent)
      .join("/");

    const response = await fetch(
      `${repoUrl}/src/${encodeURIComponent(ref)}/${filePath}`,
      {
        method: "GET",
        headers: { Authorization: authorization },
      },
    );

    if (!response.ok) {
      return { success: false, error: { message: await readError(response) } };
    }

    const content = await response.text();

    return {
      success: true,
      data: { path: input.path, ref, content, size: content.length },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to get file: ${getErrorMessage(error)}` },
    };
  }
}

export async function getFileContentStep(
  input: GetFileContentInput,
): Promise<GetFileContentResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getFileContentStep.maxRetries = 0;

export const _integrationType = "bitbucket";
