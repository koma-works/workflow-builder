import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import {
  type AiGatewayCredentials,
  getMissingFieldsError,
} from "../credentials";
import { getAddedFiles } from "../added-files";
import { getKnowledgePrompt } from "../knowledge";

type RunCodingAgentResult =
  | {
      success: true;
      data: {
        branch: string;
        branchUrl: string;
        baseBranch: string;
        model: string;
        sandboxName: string;
        sessionId: string;
        commandId: string;
      };
    }
  | { success: false; error: { message: string } };

export type RunCodingAgentCoreInput = {
  ticketTitle?: string;
  ticketDescription: string;
  repositoryUrl: string;
  baseBranch?: string;
  agentModel?: string;
  agentInstructions?: string;
  timeoutMinutes?: number | string;
  // Not a setting. What an earlier step saved about the repository.
  repositoryNotes?: string;
  // Not a setting. What people added for work on this repository.
  addedFiles?: { prompt: string; folder: string; archive: string };
};

export type RunCodingAgentInput = StepInput &
  RunCodingAgentCoreInput & {
    integrationId?: string;
  };

/**
 * Starts Claude Code in a Vercel Sandbox and returns once it is running.
 * The sandbox pushes a branch and opens the pull request when the agent is done.
 */
async function stepHandler(
  input: RunCodingAgentCoreInput,
  credentials: AiGatewayCredentials
): Promise<RunCodingAgentResult> {
  type SandboxCommand = { id: string; exitCode?: number | null };

  const fail = (message: string) => ({
    success: false as const,
    error: { message },
  });

  const apiKey = credentials.AI_GATEWAY_API_KEY;
  const vercelToken = credentials.VERCEL_TOKEN;
  const teamId = credentials.VERCEL_TEAM_ID;
  const projectId = credentials.VERCEL_PROJECT_ID;
  const gitToken = credentials.CODING_AGENT_GIT_TOKEN;
  if (!apiKey) {
    return fail(
      "AI_GATEWAY_API_KEY, VERCEL_TOKEN, VERCEL_TEAM_ID, VERCEL_PROJECT_ID and CODING_AGENT_GIT_TOKEN must be configured. Please add them in Project Integrations."
    );
  }

  const description = input.ticketDescription?.trim();
  if (!description) {
    return fail("Ticket description is required");
  }

  const repository = (input.repositoryUrl ?? "")
    .trim()
    .match(
      /^https:\/\/(github\.com|bitbucket\.org)\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/
    );
  if (!repository) {
    return fail(
      "Repository must be a GitHub or Bitbucket Cloud URL, for example https://github.com/owner/repo"
    );
  }
  const [, host, owner, repo] = repository;

  const timeoutMinutes = Number(input.timeoutMinutes || 30);
  if (
    !(
      Number.isInteger(timeoutMinutes) &&
      timeoutMinutes >= 5 &&
      timeoutMinutes <= 1440
    )
  ) {
    return fail("Time limit must be a whole number of minutes from 5 to 1440");
  }

  const title = (input.ticketTitle?.trim() || description)
    .split("\n")[0]
    .trim()
    .slice(0, 200);
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
  const runId = crypto.randomUUID().slice(0, 8);
  const branch = `agent/${slug ? `${slug}-` : ""}${runId}`;
  const baseBranch = input.baseBranch?.trim() || "main";
  const model = input.agentModel || "anthropic/claude-opus-5.6";

  const isGitHub = host === "github.com";
  const cloneUrl = `https://${host}/${owner}/${repo}.git`;
  const branchUrl = `https://${host}/${owner}/${repo}/${isGitHub ? "tree" : "branch"}/${branch}`;
  const apiHost = isGitHub ? "api.github.com" : "api.bitbucket.org";
  const pullRequestPath = isGitHub
    ? `/repos/${owner}/${repo}/pulls`
    : `/2.0/repositories/${owner}/${repo}/pullrequests`;
  const pullRequestBody = `${description.slice(0, 20_000)}\n\n---\nImplemented by a coding agent (${model}).`;
  const pullRequest = isGitHub
    ? { title, body: pullRequestBody, head: branch, base: baseBranch }
    : {
        title,
        description: pullRequestBody,
        source: { branch: { name: branch } },
        destination: { branch: { name: baseBranch } },
      };

  const prompt = [
    "Implement the ticket below in the current repository.",
    "Before you change anything, read the repository's docs folder, README and contributor docs for the parts that concern this ticket. Follow its conventions, and run its relevant checks before you finish.",
    "Leave your changes in the working tree. Do not push, switch branches or open a pull request, because that happens after you finish.",
    input.repositoryNotes,
    input.addedFiles?.prompt,
    input.agentInstructions?.trim(),
    `<ticket>\n${title}\n\n${description}\n</ticket>`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const script = `set -eo pipefail
start=$(git rev-parse HEAD)
git checkout -q -b "$AGENT_BRANCH"
if [ -d /tmp/knowledge/skills ]; then mkdir -p "$HOME/.claude" && cp -r /tmp/knowledge/skills "$HOME/.claude/"; fi
printf '%s' "$AGENT_PROMPT" | claude -p --model "$AGENT_MODEL" --dangerously-skip-permissions
git add -A
git diff --cached --quiet || git commit -q --no-verify -m "$PR_TITLE"
if [ "$(git rev-parse HEAD)" = "$start" ]; then
  echo "The agent made no changes"
  exit 0
fi
git push --no-verify origin "HEAD:refs/heads/$AGENT_BRANCH"
curl -sS --fail-with-body -X POST "$PR_URL" -H "Content-Type: application/json" --data-binary "$PR_PAYLOAD"`;

  // The firewall adds the credentials to outgoing requests, so the agent never
  // sees them, and the Git token only works for this repository
  const gitAuthorization = `Basic ${btoa(`${isGitHub ? "x-access-token" : "x-token-auth"}:${gitToken}`)}`;
  const networkPolicy = {
    allow: {
      "ai-gateway.vercel.sh": [
        { transform: [{ headers: { Authorization: `Bearer ${apiKey}` } }] },
      ],
      [host]: [
        {
          match: { path: { startsWith: `/${owner}/${repo}.git/` } },
          transform: [{ headers: { Authorization: gitAuthorization } }],
        },
      ],
      [apiHost]: [
        {
          match: { path: { exact: pullRequestPath }, method: ["POST"] },
          transform: [{ headers: { Authorization: `Bearer ${gitToken}` } }],
        },
      ],
      "*": [],
    },
  };

  const callSandbox = async (path: string, body: unknown) => {
    const response = await fetch(
      `https://api.vercel.com${path}?teamId=${encodeURIComponent(teamId || "")}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${vercelToken}`,
        },
        body: JSON.stringify(body),
      }
    );
    if (!response.ok) {
      const result = (await response.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      throw new Error(result.error?.message || `HTTP ${response.status}`);
    }
    return response;
  };

  // Files that the team added, to be extracted at the root of the sandbox
  const uploadAddedFiles = async (session: string) => {
    if (!input.addedFiles?.archive) {
      return;
    }
    const response = await fetch(
      `https://api.vercel.com${session}/fs/write?teamId=${encodeURIComponent(teamId || "")}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/gzip",
          "x-cwd": "/",
          Authorization: `Bearer ${vercelToken}`,
        },
        body: Buffer.from(input.addedFiles.archive, "base64"),
      }
    );
    if (!response.ok) {
      throw new Error(
        `could not copy the added files to the sandbox: HTTP ${response.status}`
      );
    }
  };

  // A waiting command streams one JSON object per line: logs, then the exit code
  const cloneRepository = async (commandsPath: string) => {
    const response = await callSandbox(commandsPath, {
      command: "git",
      args: [
        "clone",
        "--depth",
        "50",
        "--branch",
        baseBranch,
        cloneUrl,
        "/vercel/repo",
      ],
      env: { GIT_TERMINAL_PROMPT: "0" },
      timeout: 180_000,
      wait: true,
      logs: true,
    });
    const lines = (await response.text())
      .split("\n")
      .filter(Boolean)
      .map(
        (line) =>
          JSON.parse(line) as {
            command?: SandboxCommand;
            stream?: string;
            data?: unknown;
          }
      );
    if (lines.findLast((line) => line.command)?.command?.exitCode !== 0) {
      const output = lines
        .filter((line) => line.stream === "stderr")
        .map((line) => line.data)
        .join("")
        .trim();
      throw new Error(`could not clone ${cloneUrl}: ${output || "no output"}`);
    }
  };

  let sessionPath: string | undefined;
  try {
    const created = (await (
      await callSandbox("/v3/sandboxes", {
        projectId,
        name: `coding-agent-${runId}`,
        timeout: timeoutMinutes * 60_000,
        persistent: false,
        networkPolicy,
      })
    ).json()) as { sandbox: { name: string }; session: { id: string } };
    sessionPath = `/v2/sandboxes/sessions/${created.session.id}`;

    await cloneRepository(`${sessionPath}/cmd`);
    await uploadAddedFiles(sessionPath);

    const started = (await (
      await callSandbox(`${sessionPath}/cmd`, {
        command: "bash",
        args: ["-c", script],
        cwd: "/vercel/repo",
        env: {
          AGENT_BRANCH: branch,
          AGENT_MODEL: model,
          AGENT_PROMPT: prompt,
          PR_TITLE: title,
          PR_URL: `https://${apiHost}${pullRequestPath}`,
          PR_PAYLOAD: JSON.stringify(pullRequest),
          ANTHROPIC_BASE_URL: "https://ai-gateway.vercel.sh/claude-code",
          ANTHROPIC_AUTH_TOKEN: "added-by-sandbox-firewall",
          ANTHROPIC_API_KEY: "",
          GIT_TERMINAL_PROMPT: "0",
          GIT_AUTHOR_NAME: "Claude Code",
          GIT_AUTHOR_EMAIL: "noreply@anthropic.com",
          GIT_COMMITTER_NAME: "Claude Code",
          GIT_COMMITTER_EMAIL: "noreply@anthropic.com",
        },
      })
    ).json()) as { command: SandboxCommand };

    return {
      success: true,
      data: {
        branch,
        branchUrl,
        baseBranch,
        model,
        sandboxName: created.sandbox.name,
        sessionId: created.session.id,
        commandId: started.command.id,
      },
    };
  } catch (error) {
    // Do not leave a billed sandbox running when the agent never started
    if (sessionPath) {
      await callSandbox(`${sessionPath}/stop`, {}).catch(() => undefined);
    }
    return fail(`Failed to start coding agent: ${getErrorMessage(error)}`);
  }
}

export async function runCodingAgentStep(
  input: RunCodingAgentInput
): Promise<RunCodingAgentResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, async () => {
    const message = getMissingFieldsError(credentials);
    if (message) {
      return { success: false, error: { message } };
    }
    const [repositoryNotes, addedFiles] = await Promise.all([
      getKnowledgePrompt(credentials, input.repositoryUrl),
      getAddedFiles(input._context?.executionId, input.repositoryUrl, {
        withSkills: true,
      }),
    ]);
    return await stepHandler(
      { ...input, repositoryNotes, addedFiles },
      credentials
    );
  });
}
runCodingAgentStep.maxRetries = 0;

export const _integrationType = "ai-gateway";
