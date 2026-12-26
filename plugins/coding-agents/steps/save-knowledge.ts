import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import { getMissingFieldsError } from "../credentials";
import {
  getKnowledgePath,
  KNOWLEDGE_DRIVE,
  writeKnowledge,
} from "../knowledge";

type SaveKnowledgeResult =
  | {
      success: true;
      data: { repositoryUrl: string; drive: string; path: string };
    }
  | { success: false; error: { message: string } };

export type SaveKnowledgeInput = StepInput & {
  repositoryUrl: string;
  document: string;
  baseBranch?: string;
  commit?: string;
  integrationId?: string;
};

function toLine(name: string, value: string | undefined): string {
  const text = value?.replace(/\s+/g, " ").trim();
  return text ? `${name}: ${text}\n` : "";
}

/**
 * Saves a document about a repository for the other actions. There is no
 * stepHandler, because in an exported project no step reads it.
 */
async function saveKnowledge(
  input: SaveKnowledgeInput
): Promise<SaveKnowledgeResult> {
  const fail = (message: string) => ({
    success: false as const,
    error: { message },
  });

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};
  const missing = getMissingFieldsError(credentials);
  if (missing) {
    return fail(missing);
  }
  const repositoryUrl = input.repositoryUrl?.trim() ?? "";
  const path = getKnowledgePath(repositoryUrl);
  if (!path) {
    return fail(
      "Repository must be a GitHub or Bitbucket Cloud URL, for example https://github.com/owner/repo"
    );
  }
  const document = input.document?.trim();
  if (!document) {
    return fail("Document is empty, so there is nothing to save");
  }

  const header = [
    toLine("repository", repositoryUrl),
    toLine("branch", input.baseBranch),
    toLine("commit", input.commit),
    toLine("saved", new Date().toISOString()),
  ].join("");
  try {
    await writeKnowledge(
      credentials,
      path,
      `---\n${header}---\n\n${document}\n`
    );
    return {
      success: true,
      data: { repositoryUrl, drive: KNOWLEDGE_DRIVE, path },
    };
  } catch (error) {
    return fail(
      `Failed to save to the Vercel Drive: ${getErrorMessage(error)}`
    );
  }
}

export async function saveKnowledgeStep(
  input: SaveKnowledgeInput
): Promise<SaveKnowledgeResult> {
  "use step";

  return withStepLogging(input, () => saveKnowledge(input));
}

export const _integrationType = "ai-gateway";
