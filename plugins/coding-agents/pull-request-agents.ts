import "server-only";

import type { DiagramData } from "@komaworks/diagram-editor/format";
import { FatalError } from "workflow";
import { fetchCredentials } from "@/lib/credential-fetcher";
import type { StepContext } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import { redactSensitiveData } from "@/lib/utils/redact";
import { logStepCompleteDb, logStepStartDb } from "@/lib/workflow-logging";
import { getAddedFiles, INSTALL_SKILLS } from "./added-files";
import { ARCHITECTURE_SCHEMA, drawArchitecture } from "./architecture";
import {
  type AiGatewayCredentials,
  getMissingFieldsError,
} from "./credentials";
import { getKnowledgePrompt } from "./knowledge";

/**
 * Steps behind the Build and Test Pull Request, Explore Code and Draw
 * Architecture actions.
 *
 * Each agent runs in its own Vercel Sandbox. What an agent did is always read
 * from Vercel, never from the request that wakes the workflow, so nothing
 * inside a sandbox can report a result on its own behalf.
 */

type LogEntry = { logId: string; startTime: number };

export type PullRequestTarget = {
  integrationId?: string;
  context?: StepContext;
  host: string;
  owner: string;
  repo: string;
  // Empty when an explorer should read the repository's default branch
  branch: string;
  baseBranch: string;
  timeoutMinutes: number;
};

export type AgentTask = {
  kind: "build" | "test" | "fix" | "explore" | "diagram";
  name: string;
  model: string;
  prompt: string;
  commitMessage?: string;
};

export type RunningAgent = {
  kind: AgentTask["kind"];
  sessionId: string;
  commandId: string;
  log: LogEntry;
};

export type TestReport = {
  summary: string;
  checks: { name: string; passed: boolean }[];
  problems: { title: string; details: string; location: string }[];
  notTested: string[];
  suggestions: string[];
};

export type Exploration = {
  summary: string;
  document: string;
  branch: string;
  commit: string;
};

export type DrawnArchitecture = {
  summary: string;
  diagram: DiagramData;
  branch: string;
  commit: string;
};

export type AgentOutcome =
  | {
      success: true;
      changed: boolean;
      summary: string;
      report?: TestReport;
      exploration?: Exploration;
      architecture?: DrawnArchitecture;
    }
  | { success: false; error: string };

type AgentAnswer = {
  is_error?: boolean;
  result?: string;
  // Follows the JSON schema of the agent's task
  structured_output?: unknown;
};

class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const NO_CHANGES_EXIT_CODE = 3;
const TIMEOUT_EXIT_CODES = [124, 137];
const GITHUB_TOKEN_PATTERN = /^(gh[a-z]_|github_pat_)/;

// Wakes the workflow when the script ends, however it ends. The address only
// says "look now" and carries no result, so it is fine for the agent to see it.
const WAKE_WORKFLOW = `trap '[ -z "$CALLBACK_URL" ] || curl -sS -m 20 -o /dev/null -X POST "$CALLBACK_URL" >&2 || true' EXIT`;

const CHANGE_SCRIPT = `set -eo pipefail
${WAKE_WORKFLOW}
git clone -q --depth 50 --branch "$START_BRANCH" "$CLONE_URL" /vercel/repo >&2
cd /vercel/repo
git fetch -q --depth 50 origin "+refs/heads/$BASE_BRANCH:refs/remotes/origin/$BASE_BRANCH" >&2
git checkout -q -B "$AGENT_BRANCH" >&2
${INSTALL_SKILLS}
start=$(git rev-parse HEAD)
printf '%s' "$AGENT_PROMPT" | timeout -k 10 "$AGENT_TIMEOUT" claude -p --model "$AGENT_MODEL" --dangerously-skip-permissions --output-format json
git add -A >&2
git diff --cached --quiet || git commit -q --no-verify -m "$COMMIT_MESSAGE" >&2
[ "$(git rev-parse HEAD)" != "$start" ] || exit ${NO_CHANGES_EXIT_CODE}
git push -q --no-verify origin "HEAD:refs/heads/$AGENT_BRANCH" >&2`;

const TEST_SCRIPT = `set -eo pipefail
${WAKE_WORKFLOW}
git clone -q --depth 50 --branch "$AGENT_BRANCH" "$CLONE_URL" /vercel/repo >&2
cd /vercel/repo
git fetch -q --depth 50 origin "+refs/heads/$BASE_BRANCH:refs/remotes/origin/$BASE_BRANCH" >&2
${INSTALL_SKILLS}
printf '%s' "$AGENT_PROMPT" | timeout -k 10 "$AGENT_TIMEOUT" claude -p --model "$AGENT_MODEL" --dangerously-skip-permissions --setting-sources user --strict-mcp-config --output-format json --json-schema "$REPORT_SCHEMA"`;

// The agent only gets tools that read, and none of the repository's own hooks
// or MCP servers. The first line says what was read.
const EXPLORE_SCRIPT = `set -eo pipefail
${WAKE_WORKFLOW}
git clone -q --depth 1 \${AGENT_BRANCH:+--branch "$AGENT_BRANCH"} "$CLONE_URL" /vercel/repo >&2
cd /vercel/repo
echo "commit $(git rev-parse HEAD) $(git rev-parse --abbrev-ref HEAD)"
printf '%s' "$AGENT_PROMPT" | timeout -k 10 "$AGENT_TIMEOUT" claude -p --model "$AGENT_MODEL" --tools "Read,Grep,Glob" --permission-mode dontAsk --setting-sources user --strict-mcp-config --output-format json --json-schema "$REPORT_SCHEMA"`;

const EXPLORED_COMMIT_PATTERN = /^commit (\S+) (.+)$/m;

const EXPLORATION_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    document: { type: "string" },
  },
  required: ["summary", "document"],
  additionalProperties: false,
};

const textList = { type: "array", items: { type: "string" } };
const REPORT_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    checks: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, passed: { type: "boolean" } },
        required: ["name", "passed"],
        additionalProperties: false,
      },
    },
    problems: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          details: { type: "string" },
          location: { type: "string" },
        },
        required: ["title", "details", "location"],
        additionalProperties: false,
      },
    },
    notTested: textList,
    suggestions: textList,
  },
  required: ["summary", "checks", "problems", "notTested", "suggestions"],
  additionalProperties: false,
};

/** Agents that write about a repository and don't change or run it */
function isReader(kind: AgentTask["kind"]): boolean {
  return kind === "explore" || kind === "diagram";
}

function getSchema(kind: AgentTask["kind"]) {
  if (kind === "diagram") {
    return ARCHITECTURE_SCHEMA;
  }
  return kind === "explore" ? EXPLORATION_SCHEMA : REPORT_SCHEMA;
}

function getScript(kind: AgentTask["kind"]): string {
  if (isReader(kind)) {
    return EXPLORE_SCRIPT;
  }
  return kind === "test" ? TEST_SCRIPT : CHANGE_SCRIPT;
}

async function startLog(
  context: StepContext | undefined,
  input: unknown
): Promise<LogEntry> {
  if (context?.executionId) {
    try {
      return await logStepStartDb({
        executionId: context.executionId,
        nodeId: context.nodeId,
        nodeName: context.nodeName,
        nodeType: context.nodeType,
        input: redactSensitiveData(input),
      });
    } catch (error) {
      console.error("[Pull Request Agents] Failed to log start:", error);
    }
  }
  return { logId: "", startTime: Date.now() };
}

async function completeLog(
  log: LogEntry,
  result: { output?: unknown; error?: string }
): Promise<void> {
  if (!log.logId) {
    return;
  }
  try {
    await logStepCompleteDb({
      ...log,
      status: result.error === undefined ? "success" : "error",
      output: redactSensitiveData(result.output),
      error: result.error,
    });
  } catch (error) {
    console.error("[Pull Request Agents] Failed to log completion:", error);
  }
}

async function getCredentials(integrationId?: string) {
  const credentials: AiGatewayCredentials = integrationId
    ? await fetchCredentials(integrationId)
    : {};
  const apiKey = credentials.AI_GATEWAY_API_KEY;
  const vercelToken = credentials.VERCEL_TOKEN;
  const teamId = credentials.VERCEL_TEAM_ID;
  const projectId = credentials.VERCEL_PROJECT_ID;
  const gitToken = credentials.CODING_AGENT_GIT_TOKEN;
  if (!(apiKey && vercelToken && teamId && projectId && gitToken)) {
    throw new FatalError(
      getMissingFieldsError(credentials) ?? "The connection is incomplete"
    );
  }
  return { apiKey, vercelToken, teamId, projectId, gitToken };
}

type Credentials = Awaited<ReturnType<typeof getCredentials>>;

async function callVercel(
  credentials: Credentials,
  path: string,
  options: { body?: unknown; wait?: boolean; signal?: AbortSignal } = {}
): Promise<Response> {
  const query = new URLSearchParams({ teamId: credentials.teamId });
  if (options.wait) {
    query.set("wait", "true");
  }
  const response = await fetch(`https://api.vercel.com${path}?${query}`, {
    method: options.body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${credentials.vercelToken}`,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  if (!response.ok) {
    const result = (await response.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new HttpError(
      response.status,
      result.error?.message || `HTTP ${response.status}`
    );
  }
  return response;
}

/** Extracts a .tar.gz at the root of the sandbox */
async function uploadArchive(
  credentials: Credentials,
  sessionId: string,
  archive: string
) {
  const query = new URLSearchParams({ teamId: credentials.teamId });
  const response = await fetch(
    `https://api.vercel.com/v2/sandboxes/sessions/${sessionId}/fs/write?${query}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/gzip",
        "x-cwd": "/",
        Authorization: `Bearer ${credentials.vercelToken}`,
      },
      body: Buffer.from(archive, "base64"),
    }
  );
  if (!response.ok) {
    throw new HttpError(
      response.status,
      `The added files could not be copied to the sandbox (HTTP ${response.status})`
    );
  }
}

async function stopSandbox(credentials: Credentials, sessionId: string) {
  await callVercel(credentials, `/v2/sandboxes/sessions/${sessionId}/stop`, {
    body: {},
  }).catch(() => undefined);
}

function getGitAuthorization(host: string, gitToken: string): string {
  const user = host === "github.com" ? "x-access-token" : "x-token-auth";
  return `Basic ${btoa(`${user}:${gitToken}`)}`;
}

/**
 * Asks the Git host for the repository the way a clone does. Git itself only
 * says that it can't ask for a username, whatever is wrong with the token.
 */
async function checkGitAccess(
  { host, owner, repo }: PullRequestTarget,
  gitToken: string
): Promise<void> {
  const response = await fetch(
    `https://${host}/${owner}/${repo}.git/info/refs?service=git-upload-pack`,
    {
      headers: {
        Authorization: getGitAuthorization(host, gitToken),
        "User-Agent": "git/workflow-builder",
      },
      signal: AbortSignal.timeout(20_000),
    }
  ).catch(() => undefined);
  // Anything else, such as an outage, shows up in the clone
  if (!(response && [401, 403, 404].includes(response.status))) {
    return;
  }

  const isGitHub = host === "github.com";
  const looksLikeGitHub = GITHUB_TOKEN_PATTERN.test(gitToken);
  if (looksLikeGitHub && !isGitHub) {
    throw new FatalError(
      "The connection's Git Access Token is a GitHub token, but the repository is on Bitbucket. Use a connection with a Bitbucket token."
    );
  }
  const needed = isGitHub
    ? "It needs a GitHub token that can read the repository's contents."
    : "It needs a Bitbucket access token with the Repositories: Read permission, or an Atlassian API token created with scopes, including read:repository:bitbucket.";
  throw new FatalError(
    `${host} refused the connection's Git Access Token for ${owner}/${repo} (HTTP ${response.status}). ${needed} Also check the repository URL and that the token has not expired.`
  );
}

/**
 * The firewall adds the credentials to outgoing requests, so no agent ever
 * holds them. Testing and exploring agents can clone the repository but not
 * push to it. An explorer reaches nothing else, because it only reads.
 */
function getNetworkPolicy(
  target: PullRequestTarget,
  kind: AgentTask["kind"],
  { apiKey, gitToken }: Credentials,
  callbackUrl: string
) {
  const transform = [
    { headers: { Authorization: getGitAuthorization(target.host, gitToken) } },
  ];
  const repositoryPath = `/${target.owner}/${target.repo}.git`;
  const paths =
    kind === "test" || isReader(kind)
      ? [
          { exact: `${repositoryPath}/info/refs` },
          { exact: `${repositoryPath}/git-upload-pack` },
        ]
      : [{ startsWith: `${repositoryPath}/` }];

  const otherHosts: Record<string, []> = isReader(kind) ? {} : { "*": [] };
  if (isReader(kind) && callbackUrl.startsWith("https://")) {
    otherHosts[new URL(callbackUrl).hostname] = [];
  }

  return {
    allow: {
      "ai-gateway.vercel.sh": [
        { transform: [{ headers: { Authorization: `Bearer ${apiKey}` } }] },
      ],
      [target.host]: paths.map((path) => ({ match: { path }, transform })),
      ...otherHosts,
    },
  };
}

// The workflow also checks on a timer, so an address that the sandbox can't
// reach (localhost, a protected preview) only means it notices later
function getCallbackUrl(token: string): string {
  const base =
    process.env.BETTER_AUTH_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");
  return base
    ? `${base.replace(/\/+$/, "")}/.well-known/workflow/v1/webhook/${encodeURIComponent(token)}`
    : "";
}

export async function startAction(
  context: StepContext | undefined,
  input: unknown
): Promise<LogEntry> {
  "use step";
  return await startLog(context, input);
}
startAction.maxRetries = 0;

export async function completeAction(
  log: LogEntry,
  result: { output?: unknown; error?: string }
): Promise<void> {
  "use step";
  await completeLog(log, result);
}

/** What was saved about the repository, for an agent's prompt */
export async function readRepositoryNotes(
  target: PullRequestTarget
): Promise<string> {
  "use step";
  const credentials = target.integrationId
    ? await fetchCredentials(target.integrationId)
    : {};
  return await getKnowledgePrompt(
    credentials,
    `https://${target.host}/${target.owner}/${target.repo}`
  );
}

/** Starts an agent in a new sandbox and returns while it is still working */
export async function startAgent(
  target: PullRequestTarget,
  task: AgentTask,
  callbackToken: string
): Promise<RunningAgent> {
  "use step";

  // Its own ID, so the node on the canvas keeps the state of the whole action.
  // An explorer works alone, so the log of its action already says it all.
  const log = await startLog(
    target.context && !isReader(task.kind)
      ? {
          ...target.context,
          nodeId: `${target.context.nodeId}:${task.name}`,
          nodeName: `${target.context.nodeName}: ${task.name}`,
        }
      : undefined,
    { branch: target.branch, model: task.model, prompt: task.prompt }
  );
  const callbackUrl = getCallbackUrl(callbackToken);

  let credentials: Credentials | undefined;
  let sessionId: string | undefined;
  try {
    credentials = await getCredentials(target.integrationId);
    await checkGitAccess(target, credentials.gitToken);
    // Not for an explorer, because other groups can read what it writes
    const added = isReader(task.kind)
      ? undefined
      : await getAddedFiles(
          target.context?.executionId,
          `https://${target.host}/${target.owner}/${target.repo}`,
          { withSkills: true }
        );
    const created = (await (
      await callVercel(credentials, "/v3/sandboxes", {
        body: {
          projectId: credentials.projectId || "",
          name: `${isReader(task.kind) ? "code" : "pull-request"}-${task.kind}-${crypto.randomUUID().slice(0, 8)}`,
          // Room for cloning and pushing around the agent's own time limit
          timeout: (target.timeoutMinutes + 5) * 60_000,
          persistent: false,
          networkPolicy: getNetworkPolicy(
            target,
            task.kind,
            credentials,
            callbackUrl
          ),
        },
      })
    ).json()) as { session: { id: string } };
    sessionId = created.session.id;
    if (added?.archive) {
      await uploadArchive(credentials, sessionId, added.archive);
    }

    const started = (await (
      await callVercel(credentials, `/v2/sandboxes/sessions/${sessionId}/cmd`, {
        body: {
          command: "bash",
          args: ["-c", getScript(task.kind)],
          env: {
            CALLBACK_URL: callbackUrl,
            CLONE_URL: `https://${target.host}/${target.owner}/${target.repo}.git`,
            START_BRANCH:
              task.kind === "build" ? target.baseBranch : target.branch,
            AGENT_BRANCH: target.branch,
            BASE_BRANCH: target.baseBranch,
            AGENT_MODEL: task.model,
            AGENT_PROMPT: [added?.prompt, task.prompt]
              .filter(Boolean)
              .join("\n\n"),
            AGENT_TIMEOUT: `${target.timeoutMinutes * 60}`,
            COMMIT_MESSAGE: task.commitMessage ?? "",
            REPORT_SCHEMA: JSON.stringify(getSchema(task.kind)),
            ANTHROPIC_BASE_URL: "https://ai-gateway.vercel.sh/claude-code",
            ANTHROPIC_AUTH_TOKEN: "added-by-sandbox-firewall",
            ANTHROPIC_API_KEY: "",
            // An explorer can't reach the hosts this traffic goes to
            ...(isReader(task.kind) && {
              CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
            }),
            GIT_TERMINAL_PROMPT: "0",
            GIT_AUTHOR_NAME: "Claude Code",
            GIT_AUTHOR_EMAIL: "noreply@anthropic.com",
            GIT_COMMITTER_NAME: "Claude Code",
            GIT_COMMITTER_EMAIL: "noreply@anthropic.com",
          },
        },
      })
    ).json()) as { command: { id: string } };

    return { kind: task.kind, sessionId, commandId: started.command.id, log };
  } catch (error) {
    console.error("[Pull Request Agents] Failed to start agent:", error);
    // Do not leave a billed sandbox running when the agent never started
    if (credentials && sessionId) {
      await stopSandbox(credentials, sessionId);
    }
    const message = `Could not start the agent: ${getErrorMessage(error)}`;
    console.error("[Pull Request Agents] Failed to start agent:", message);
    await completeLog(log, { error: message });
    throw new FatalError(message);
  }
}
// A retry could start a second agent
startAgent.maxRetries = 0;

/**
 * Exit code of the agent's command, "running", or "lost" when the sandbox is
 * gone. Vercel only records an exit code for a request that waits for it.
 */
async function getCommandState(
  credentials: Credentials,
  agent: RunningAgent
): Promise<number | "running" | "lost"> {
  const sessionPath = `/v2/sandboxes/sessions/${agent.sessionId}`;
  try {
    const response = await callVercel(
      credentials,
      `${sessionPath}/cmd/${agent.commandId}`,
      { wait: true, signal: AbortSignal.timeout(20_000) }
    );
    const { command } = (await response.json()) as {
      command: { exitCode: number | null };
    };
    if (command.exitCode !== null) {
      return Number(command.exitCode);
    }
  } catch (error) {
    if (error instanceof HttpError && [401, 403].includes(error.status)) {
      throw error;
    }
    // Still running, or a passing failure. The session tells which.
  }

  try {
    const response = await callVercel(credentials, sessionPath);
    const { session } = (await response.json()) as {
      session: { status: string };
    };
    return ["pending", "running"].includes(session.status) ? "running" : "lost";
  } catch (error) {
    return error instanceof HttpError && [404, 410].includes(error.status)
      ? "lost"
      : "running";
  }
}

async function readOutput(credentials: Credentials, agent: RunningAgent) {
  const response = await callVercel(
    credentials,
    `/v2/sandboxes/sessions/${agent.sessionId}/cmd/${agent.commandId}/logs`
  );
  const lines = (await response.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { stream?: string; data?: unknown });
  const join = (stream: string) =>
    lines
      .filter((line) => line.stream === stream && typeof line.data === "string")
      .map((line) => line.data)
      .join("")
      .trim();
  return { stdout: join("stdout"), stderr: join("stderr") };
}

function readCommit(stdout: string) {
  const [, commit = "", branch = ""] =
    stdout.match(EXPLORED_COMMIT_PATTERN) ?? [];
  return { commit, branch };
}

function readExploration(stdout: string, answer: AgentAnswer): AgentOutcome {
  const written = answer.structured_output as
    | Pick<Exploration, "summary" | "document">
    | undefined;
  const document = written?.document.trim();
  if (!(written && document)) {
    return { success: false, error: "The agent did not write a document" };
  }
  const summary = written.summary.trim();
  return {
    success: true,
    changed: false,
    summary,
    exploration: { summary, document, ...readCommit(stdout) },
  };
}

function readArchitecture(stdout: string, answer: AgentAnswer): AgentOutcome {
  if (!answer.structured_output) {
    return {
      success: false,
      error: "The agent did not describe the architecture",
    };
  }
  try {
    const drawn = drawArchitecture(answer.structured_output);
    return {
      success: true,
      changed: false,
      summary: drawn.summary,
      architecture: { ...drawn, ...readCommit(stdout) },
    };
  } catch (error) {
    return {
      success: false,
      error: `The agent's answer could not be drawn: ${getErrorMessage(error)}`,
    };
  }
}

function readOutcome(
  kind: AgentTask["kind"],
  exitCode: number,
  { stdout, stderr }: { stdout: string; stderr: string }
): AgentOutcome {
  if (TIMEOUT_EXIT_CODES.includes(exitCode)) {
    return { success: false, error: "The agent did not finish in time" };
  }

  const line = stdout
    .split("\n")
    .findLast((entry) => entry.includes('"type":"result"'));
  const answer = line ? (JSON.parse(line) as AgentAnswer) : undefined;
  const changed = exitCode !== NO_CHANGES_EXIT_CODE;
  if ((changed && exitCode !== 0) || !answer || answer.is_error) {
    if (stderr.includes("could not read Username")) {
      return {
        success: false,
        error:
          "The sandbox could not sign in to the Git host, although the Git Access Token works. Vercel adds the token to the sandbox's requests, which needs a Pro or Enterprise plan.",
      };
    }
    // An agent's own error is in its answer, one from git is in stderr
    const reason = answer?.is_error ? answer.result : stderr.slice(-1000);
    return {
      success: false,
      error: reason || `The agent stopped with code ${exitCode}`,
    };
  }
  if (isReader(kind)) {
    return kind === "diagram"
      ? readArchitecture(stdout, answer)
      : readExploration(stdout, answer);
  }
  if (kind !== "test") {
    return { success: true, changed, summary: answer.result?.trim() ?? "" };
  }

  const report = answer.structured_output as TestReport | undefined;
  if (!report?.checks.length) {
    return { success: false, error: "The testing agent did not test anything" };
  }
  // A failed check counts as a problem, also when the agent didn't list one
  if (report.problems.length === 0) {
    report.problems = report.checks
      .filter((check) => !check.passed)
      .map((check) => ({ title: check.name, details: "", location: "" }));
  }
  return { success: true, changed: false, summary: report.summary, report };
}

/**
 * Returns what the agent did and stops its sandbox, or null while it is still
 * working. With `giveUp`, an agent that is still working has failed.
 */
export async function collectAgent(
  target: PullRequestTarget,
  agent: RunningAgent,
  giveUp: boolean
): Promise<AgentOutcome | null> {
  "use step";

  const credentials = await getCredentials(target.integrationId);
  const state = await getCommandState(credentials, agent);
  if (state === "running" && !giveUp) {
    return null;
  }

  const outcome: AgentOutcome =
    typeof state === "number"
      ? readOutcome(agent.kind, state, await readOutput(credentials, agent))
      : {
          success: false,
          error:
            state === "lost"
              ? "The sandbox stopped before the agent was done"
              : "The agent did not finish in time",
        };

  await stopSandbox(credentials, agent.sessionId);
  await completeLog(
    agent.log,
    outcome.success
      ? { output: outcome.report ?? { summary: outcome.summary } }
      : { error: outcome.error }
  );
  return outcome;
}

/** Stops an agent whose result can no longer be collected */
export async function abandonAgent(
  target: PullRequestTarget,
  agent: RunningAgent,
  error: string
): Promise<void> {
  "use step";
  await completeLog(agent.log, { error });
  await stopSandbox(
    await getCredentials(target.integrationId),
    agent.sessionId
  );
}

async function callGitHost(
  target: PullRequestTarget,
  path: string,
  body: unknown
): Promise<unknown> {
  const { gitToken } = await getCredentials(target.integrationId);
  const repositoryUrl =
    target.host === "github.com"
      ? `https://api.github.com/repos/${target.owner}/${target.repo}`
      : `https://api.bitbucket.org/2.0/repositories/${target.owner}/${target.repo}`;
  const response = await fetch(`${repositoryUrl}${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${gitToken}`,
      "User-Agent": "workflow-builder",
    },
    body: JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as {
    message?: string;
    errors?: { message?: string }[];
    error?: { message?: string };
  };
  if (response.ok) {
    return result;
  }

  const message =
    result.errors?.[0]?.message ||
    result.error?.message ||
    result.message ||
    `HTTP ${response.status}`;
  // Only a passing failure is worth a retry
  if (response.status === 429 || response.status >= 500) {
    throw new Error(message);
  }
  throw new FatalError(message);
}

export async function openPullRequest(
  target: PullRequestTarget,
  title: string,
  body: string
): Promise<{ number: number; url: string }> {
  "use step";

  try {
    if (target.host === "github.com") {
      const created = (await callGitHost(target, "/pulls", {
        title,
        body,
        head: target.branch,
        base: target.baseBranch,
      })) as { number: number; html_url: string };
      return { number: created.number, url: created.html_url };
    }
    const created = (await callGitHost(target, "/pullrequests", {
      title,
      description: body,
      source: { branch: { name: target.branch } },
      destination: { branch: { name: target.baseBranch } },
    })) as { id: number; links: { html: { href: string } } };
    return { number: created.id, url: created.links.html.href };
  } catch (error) {
    const message = `Could not open a pull request for ${target.branch}: ${getErrorMessage(error)}`;
    throw FatalError.is(error) ? new FatalError(message) : new Error(message);
  }
}

export async function commentOnPullRequest(
  target: PullRequestTarget,
  pullRequestNumber: number,
  text: string
): Promise<void> {
  "use step";

  try {
    if (target.host === "github.com") {
      // On GitHub, comments on a pull request belong to its issue
      await callGitHost(target, `/issues/${pullRequestNumber}/comments`, {
        body: text,
      });
    } else {
      await callGitHost(target, `/pullrequests/${pullRequestNumber}/comments`, {
        content: { raw: text },
      });
    }
  } catch (error) {
    const message = `Could not comment on the pull request: ${getErrorMessage(error)}`;
    throw FatalError.is(error) ? new FatalError(message) : new Error(message);
  }
}
