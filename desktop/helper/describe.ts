/** Puts Claude's tool calls in words for the person */
import { existsSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import type { ApprovalRequest } from "../src/protocol";

type Input = Record<string, unknown>;

const MAX_LABEL = 100;

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function shorten(value: string): string {
  const line = value.replaceAll(/\s+/g, " ").trim();
  return line.length > MAX_LABEL ? `${line.slice(0, MAX_LABEL)}...` : line;
}

/** The path as seen from the folder, or the whole path when it is outside */
function describePath(folder: string, value: unknown) {
  const path = resolve(folder, text(value));
  const inside = relative(folder, path);
  const isOutside = inside.startsWith("..") || isAbsolute(inside);
  return { path: isOutside ? path : inside || ".", isOutside };
}

export function getStepLabel(
  folder: string,
  tool: string,
  input: Input
): string {
  const { path } = describePath(folder, input.file_path ?? input.path);
  switch (tool) {
    case "Read":
      return `Reading ${path}`;
    case "Glob":
      return `Looking for files like ${shorten(text(input.pattern))}`;
    case "Grep":
      return `Searching for ${shorten(text(input.pattern))}`;
    case "Edit":
      return `Editing ${path}`;
    case "Write":
      return `Writing ${path}`;
    case "Bash":
      return `Running ${shorten(text(input.command))}`;
    case "WebFetch":
      return `Opening ${shorten(text(input.url))}`;
    case "WebSearch":
      return `Searching the web for ${shorten(text(input.query))}`;
    default:
      return `Using ${tool}`;
  }
}

export function getApprovalRequest(
  folder: string,
  id: string,
  tool: string,
  input: Input,
  reason?: string
): ApprovalRequest {
  if (tool === "Bash") {
    // Anything besides the command itself changes how it runs, so show it all
    const { command, description, ...rest } = input;
    const hasMore = Object.keys(rest).length > 0;
    return {
      id,
      reason,
      kind: "command",
      command: hasMore
        ? `${text(command)}\n\n${JSON.stringify(rest, null, 2)}`
        : text(command),
      description: text(description) || undefined,
    };
  }
  if (tool === "Edit") {
    return {
      id,
      reason,
      kind: "edit",
      ...describePath(folder, input.file_path),
      before: text(input.old_string),
      after: text(input.new_string),
      isEveryMatch: input.replace_all === true,
    };
  }
  if (tool === "Write") {
    return {
      id,
      reason,
      kind: "write",
      ...describePath(folder, input.file_path),
      content: text(input.content),
      isNew: !existsSync(resolve(folder, text(input.file_path))),
    };
  }
  return {
    id,
    reason,
    kind: "other",
    tool,
    details: JSON.stringify(input, null, 2),
  };
}
