/**
 * Runs Claude in the folder that the person opened. The desktop app starts
 * this program once for each chat, with the folder as its working directory,
 * and talks to it in lines of JSON (see src/protocol.ts).
 *
 * Environment: ANTHROPIC_API_KEY, CLAUDE_CONFIG_DIR and CLAUDE_BINARY.
 */
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import {
  type CanUseTool,
  type PermissionResult,
  query,
  type SDKAssistantMessage,
  type SDKMessage,
  type SDKResultMessage,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk/core";
import type { FailureKind, FromHelper, ToHelper } from "../src/protocol";
import { getApprovalRequest, getStepLabel } from "./describe";

const MODEL = "claude-opus-5-6";
const TOOLS = [
  "Read",
  "Glob",
  "Grep",
  "Edit",
  "Write",
  "Bash",
  "WebFetch",
  "WebSearch",
];
/** Always ask, even for commands that Claude Code sees as harmless */
const ASK_FIRST = ["Edit", "Write", "Bash", "WebFetch", "WebSearch"];
const MAX_DETAIL = 2000;

const folder = process.cwd();

function emit(message: FromHelper) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

/** The person's messages, in the form of a stream that stays open */
class Inbox implements AsyncIterable<SDKUserMessage> {
  private readonly waiting: SDKUserMessage[] = [];
  private wake: (() => void) | undefined;

  push(text: string) {
    this.waiting.push({
      type: "user",
      message: { role: "user", content: text },
      parent_tool_use_id: null,
    });
    this.wake?.();
  }

  async *[Symbol.asyncIterator]() {
    while (true) {
      const next = this.waiting.shift();
      if (next) {
        yield next;
        continue;
      }
      await new Promise<void>((resolve) => {
        this.wake = resolve;
      });
    }
  }
}

const inbox = new Inbox();
const openApprovals = new Map<string, (isAllowed: boolean) => void>();
let isStopping = false;

const askPerson: CanUseTool = (
  tool,
  input,
  { signal, toolUseID, decisionReason }
) =>
  new Promise<PermissionResult>((resolve) => {
    const close = () => {
      openApprovals.delete(toolUseID);
      signal.removeEventListener("abort", handleAbort);
    };
    const handleAbort = () => {
      close();
      emit({ type: "approval-closed", id: toolUseID });
      resolve({ behavior: "deny", message: "The person stopped the answer" });
    };
    if (signal.aborted) {
      handleAbort();
      return;
    }
    signal.addEventListener("abort", handleAbort);
    openApprovals.set(toolUseID, (isAllowed) => {
      close();
      resolve(
        isAllowed
          ? { behavior: "allow", updatedInput: input }
          : {
              behavior: "deny",
              message:
                "The person said no to this. Don't try it in another way. Ask what they want instead.",
            }
      );
    });
    emit({
      type: "approval",
      request: getApprovalRequest(
        folder,
        toolUseID,
        tool,
        input,
        decisionReason
      ),
    });
  });

function getInstructions(): string {
  const guides = ["CLAUDE.md", "AGENTS.md"].filter((name) => existsSync(name));
  return [
    "You work in a desktop app, in a folder on the person's computer. The app asks them before each edit, command and web request, so don't ask for permission in your own words.",
    "The app shows your answers as plain text. Don't use Markdown headings, tables or bold text.",
    guides.length > 0 &&
      `This project has instructions in ${guides.join(" and ")}. Read them before you change anything.`,
  ]
    .filter(Boolean)
    .join("\n");
}

const claude = query({
  prompt: inbox,
  options: {
    cwd: folder,
    model: MODEL,
    pathToClaudeCodeExecutable: process.env.CLAUDE_BINARY,
    env: {
      ...process.env,
      CLAUDE_AGENT_SDK_CLIENT_APP: "workflow-builder-desktop",
      // Commands that Claude runs don't get the API key
      CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1",
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
      CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    },
    systemPrompt: {
      type: "preset",
      preset: "claude_code",
      append: getInstructions(),
    },
    tools: TOOLS,
    permissionMode: "default",
    canUseTool: askPerson,
    // No settings files: hooks and MCP servers in them can run commands, and
    // their rules can allow edits and commands without asking
    settingSources: [],
    settings: { permissions: { ask: ASK_FIRST } },
    settingsDelivery: "initialize",
    strictMcpConfig: true,
    includePartialMessages: true,
    persistSession: false,
  },
});

function getFailureKind(error: string | undefined): FailureKind {
  switch (error) {
    case "authentication_failed":
      return "key";
    case "billing_error":
      return "credits";
    case "rate_limit":
    case "overloaded":
      return "limit";
    default:
      return "other";
  }
}

function getResultText(content: unknown): string {
  const parts = Array.isArray(content) ? content : [content];
  return parts
    .map((part) =>
      typeof part === "string"
        ? part
        : ((part as { text?: string })?.text ?? "")
    )
    .join("\n")
    .slice(0, MAX_DETAIL);
}

let failure: { kind: FailureKind; code?: string } | undefined;

function stop() {
  claude.interrupt().catch((error) => console.error(error));
}

function handleAssistant({ error, message }: SDKAssistantMessage) {
  if (error) {
    failure = { kind: getFailureKind(error), code: error };
  }
  for (const block of message.content) {
    if (block.type === "tool_use") {
      const input = block.input as Record<string, unknown>;
      const label = getStepLabel(folder, block.name, input);
      emit({ type: "step", id: block.id, label });
    }
  }
}

function handleToolResults({ message }: SDKUserMessage) {
  for (const block of Array.isArray(message.content) ? message.content : []) {
    if (block.type === "tool_result") {
      emit({
        type: "step-done",
        id: block.tool_use_id,
        detail: getResultText(block.content),
        isError: block.is_error === true,
      });
    }
  }
}

function handleResult(result: SDKResultMessage) {
  if (result.stop_reason === "refusal") {
    failure = { kind: "refusal" };
  } else if (result.is_error && !failure) {
    failure = { kind: "other", code: result.subtype };
  }
  if (failure && !isStopping) {
    emit({ type: "failed", ...failure });
  }
  emit({
    type: "done",
    costUsd: result.total_cost_usd,
    isStopped: isStopping,
  });
  failure = undefined;
  isStopping = false;
}

function handleMessage(message: SDKMessage) {
  switch (message.type) {
    case "stream_event": {
      const { event } = message;
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        emit({ type: "text", text: event.delta.text });
      }
      break;
    }
    case "assistant":
      handleAssistant(message);
      break;
    case "user":
      handleToolResults(message);
      break;
    case "result":
      handleResult(message);
      break;
    case "system":
      // Trying again for minutes doesn't make a wrong key right
      if (
        message.subtype === "api_retry" &&
        message.error === "authentication_failed"
      ) {
        failure = { kind: "key", code: message.error };
        stop();
      }
      break;
    default:
  }
}

function handleLine(line: string) {
  const message = JSON.parse(line) as ToHelper;
  if (message.type === "send") {
    inbox.push(message.text);
  } else if (message.type === "answer") {
    openApprovals.get(message.id)?.(message.isAllowed);
  } else {
    isStopping = true;
    stop();
  }
}

function quit() {
  claude.close();
  process.exit(0);
}

process.on("SIGTERM", quit);
// The app closed, or started a new chat
createInterface({ input: process.stdin })
  .on("line", handleLine)
  .on("close", quit);

try {
  for await (const message of claude) {
    handleMessage(message);
  }
} catch (error) {
  console.error(error);
  emit({
    type: "failed",
    kind: "other",
    code: error instanceof Error ? error.message.slice(0, 300) : undefined,
  });
  process.exit(1);
}
