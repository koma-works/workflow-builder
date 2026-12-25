import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import type {
  ProjectPullRequests,
  PullRequest,
  PullRequestState,
  RepositoryOption,
  RepositoryProvider,
} from "@/lib/projects-shared";
import { getErrorMessage } from "@/lib/utils";
import { listPullRequestsStep } from "@/plugins/bitbucket/steps/list-pull-requests";
import { listRepositoriesStep } from "@/plugins/bitbucket/steps/list-repositories";
import { ProjectError } from "./project-error";

const PAGE_SIZE = 50;
const REPOSITORY_NAME = /^[\w.-]+\/[\w.-]+$/;
const ONLY_DOTS = /^\.+$/;

type LinkedRepository = {
  provider: RepositoryProvider;
  fullName: string;
  integrationId: string;
};

type GitHubRepository = {
  full_name: string;
  description: string | null;
  default_branch: string;
};

type GitHubPullRequest = {
  number: number;
  title: string;
  state: "open" | "closed";
  merged_at: string | null;
  user: { login: string } | null;
  head: { ref: string };
  base: { ref: string };
  updated_at: string;
  html_url: string;
};

/** Whether this is "owner/name", with nothing that changes the request path */
export function isRepositoryName(fullName: string): boolean {
  return (
    REPOSITORY_NAME.test(fullName) &&
    !fullName.split("/").some((part) => ONLY_DOTS.test(part))
  );
}

async function githubGet<T>(integrationId: string, path: string): Promise<T> {
  const { GITHUB_TOKEN } = await fetchCredentials(integrationId);
  if (!GITHUB_TOKEN) {
    throw new ProjectError("The GitHub connection has no token");
  }
  return providerGet<T>(
    `https://api.github.com${path}`,
    `Bearer ${GITHUB_TOKEN}`
  );
}

async function bitbucketGet<T>(
  integrationId: string,
  path: string
): Promise<T> {
  const { BITBUCKET_API_TOKEN, BITBUCKET_EMAIL } =
    await fetchCredentials(integrationId);
  if (!BITBUCKET_API_TOKEN) {
    throw new ProjectError("The Bitbucket connection has no token");
  }
  return providerGet<T>(
    `https://api.bitbucket.org/2.0${path}`,
    BITBUCKET_EMAIL
      ? `Basic ${Buffer.from(`${BITBUCKET_EMAIL}:${BITBUCKET_API_TOKEN}`).toString("base64")}`
      : `Bearer ${BITBUCKET_API_TOKEN}`
  );
}

async function providerGet<T>(url: string, authorization: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: "application/json", Authorization: authorization },
    cache: "no-store",
  });
  if (response.ok) {
    return (await response.json()) as T;
  }
  if (response.status === 404) {
    throw new ProjectError(
      "Repository not found, or the connection can't read it",
      404
    );
  }
  if (response.status === 401) {
    throw new ProjectError("The connection's token was rejected");
  }
  throw new ProjectError(`The request failed with HTTP ${response.status}`);
}

/** The repository's exact name and default branch, read from the provider */
export async function readRepository(
  provider: RepositoryProvider,
  integrationId: string,
  fullName: string
): Promise<{ fullName: string; defaultBranch: string | null }> {
  if (provider === "github") {
    const repository = await githubGet<GitHubRepository>(
      integrationId,
      `/repos/${fullName}`
    );
    return {
      fullName: repository.full_name,
      defaultBranch: repository.default_branch,
    };
  }
  const repository = await bitbucketGet<{
    full_name: string;
    mainbranch?: { name: string } | null;
  }>(integrationId, `/repositories/${fullName}`);
  return {
    fullName: repository.full_name,
    defaultBranch: repository.mainbranch?.name ?? null,
  };
}

async function searchGitHubRepositories(
  integrationId: string,
  search: string
): Promise<RepositoryOption[]> {
  const repositories = await githubGet<GitHubRepository[]>(
    integrationId,
    "/user/repos?per_page=100&sort=updated"
  );
  return repositories
    .filter(({ full_name }) =>
      full_name.toLowerCase().includes(search.toLowerCase())
    )
    .slice(0, PAGE_SIZE)
    .map(({ full_name, description }) => ({
      fullName: full_name,
      description: description || null,
    }));
}

async function searchBitbucketRepositories(
  integrationId: string,
  search: string
): Promise<RepositoryOption[]> {
  // "workspace/name" searches a workspace other than the connection's default
  const [first, ...rest] = search.split("/");
  const isScoped = rest.length > 0;
  const result = await listRepositoriesStep({
    integrationId,
    workspace: isScoped ? first : undefined,
    query: isScoped ? rest.join("/") : first,
    pageLen: PAGE_SIZE,
  });
  if (!result.success) {
    throw new ProjectError(
      result.error.message.startsWith("Workspace is required")
        ? "This connection has no default workspace. Search for workspace/repository."
        : result.error.message
    );
  }
  return result.data.repositories.map(({ fullName, description }) => ({
    fullName,
    description: description || null,
  }));
}

export function searchRepositories(
  provider: RepositoryProvider,
  integrationId: string,
  search: string
): Promise<RepositoryOption[]> {
  return provider === "github"
    ? searchGitHubRepositories(integrationId, search)
    : searchBitbucketRepositories(integrationId, search);
}

function getGitHubState(pullRequest: GitHubPullRequest): PullRequest["state"] {
  if (pullRequest.state === "open") {
    return "open";
  }
  return pullRequest.merged_at ? "merged" : "declined";
}

async function listGitHubPullRequests(
  { integrationId, fullName }: LinkedRepository,
  state: PullRequestState
): Promise<PullRequest[]> {
  const pullRequests = await githubGet<GitHubPullRequest[]>(
    integrationId,
    `/repos/${fullName}/pulls?state=${state}&sort=updated&direction=desc&per_page=${PAGE_SIZE}`
  );
  return pullRequests.map((pullRequest) => ({
    id: pullRequest.number,
    repository: fullName,
    provider: "github",
    title: pullRequest.title,
    state: getGitHubState(pullRequest),
    author: pullRequest.user?.login ?? null,
    sourceBranch: pullRequest.head.ref,
    destinationBranch: pullRequest.base.ref,
    updatedOn: pullRequest.updated_at,
    url: pullRequest.html_url,
  }));
}

function getBitbucketState(state: string): PullRequest["state"] {
  if (state === "OPEN") {
    return "open";
  }
  return state === "MERGED" ? "merged" : "declined";
}

async function listBitbucketPullRequests(
  { integrationId, fullName }: LinkedRepository,
  state: PullRequestState
): Promise<PullRequest[]> {
  const result = await listPullRequestsStep({
    integrationId,
    repositoryUrl: fullName,
    state: state === "open" ? "OPEN" : "ALL",
    pageLen: PAGE_SIZE,
  });
  if (!result.success) {
    throw new ProjectError(result.error.message);
  }
  return result.data.pullRequests.map((pullRequest) => ({
    id: pullRequest.id,
    repository: fullName,
    provider: "bitbucket",
    title: pullRequest.title,
    state: getBitbucketState(pullRequest.state),
    author: pullRequest.author ?? null,
    sourceBranch: pullRequest.sourceBranch,
    destinationBranch: pullRequest.destinationBranch,
    updatedOn: pullRequest.updatedOn,
    url: pullRequest.url,
  }));
}

/** Pull requests of all repositories, last updated first */
export async function listPullRequests(
  repositories: LinkedRepository[],
  state: PullRequestState
): Promise<ProjectPullRequests> {
  const failedRepositories: ProjectPullRequests["failedRepositories"] = [];
  const results = await Promise.all(
    repositories.map(async (repository) => {
      try {
        return repository.provider === "github"
          ? await listGitHubPullRequests(repository, state)
          : await listBitbucketPullRequests(repository, state);
      } catch (error) {
        failedRepositories.push({
          repository: repository.fullName,
          message: getErrorMessage(error),
        });
        return [];
      }
    })
  );
  return {
    pullRequests: results
      .flat()
      .sort((a, b) => Date.parse(b.updatedOn) - Date.parse(a.updatedOn)),
    failedRepositories,
  };
}
