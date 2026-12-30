import type { StepInput } from "@/lib/steps/step-handler";
import type { PullRequestTarget } from "./pull-request-agents";

/** What the actions have in common that only read a repository */
export type ReadRepositoryInput = StepInput & {
  repositoryUrl: string;
  /** Empty means the repository's default branch */
  baseBranch?: string;
  integrationId?: string;
};

const REPOSITORY_URL =
  /^https:\/\/(github\.com|bitbucket\.org)\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;

/** Checks the settings of an agent that only reads a repository */
export function getReadTarget(
  input: ReadRepositoryInput,
  timeout: number | string | undefined
): PullRequestTarget {
  const match = (input.repositoryUrl ?? "").trim().match(REPOSITORY_URL);
  if (!match) {
    throw new Error(
      "Repository must be a GitHub or Bitbucket Cloud URL, for example https://github.com/owner/repo"
    );
  }
  const [, host, owner, repo] = match;

  const timeoutMinutes = Number(timeout || 20);
  if (
    !(
      Number.isInteger(timeoutMinutes) &&
      timeoutMinutes >= 5 &&
      timeoutMinutes <= 120
    )
  ) {
    throw new Error(
      "Time limit must be a whole number of minutes from 5 to 120"
    );
  }

  const branch = input.baseBranch?.trim() ?? "";
  return {
    integrationId: input.integrationId,
    context: input._context,
    host,
    owner,
    repo,
    branch,
    baseBranch: branch,
    timeoutMinutes,
  };
}
