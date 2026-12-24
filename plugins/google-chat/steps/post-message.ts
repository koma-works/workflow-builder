import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { GoogleChatCredentials } from "../credentials";

type PostMessageResult =
  | { success: true; data: { messageName: string; threadName: string } }
  | { success: false; error: { message: string } };

export type PostMessageCoreInput = {
  message: string;
  threadKey?: string;
};

export type PostMessageInput = StepInput &
  PostMessageCoreInput & {
    integrationId?: string;
  };

/**
 * Core logic - portable between app and export
 */
async function stepHandler(
  input: PostMessageCoreInput,
  credentials: GoogleChatCredentials
): Promise<PostMessageResult> {
  type ChatResponse = {
    name?: string;
    thread?: { name?: string };
    error?: { message?: string };
  };

  const fail = (message: string) => ({
    success: false as const,
    error: { message },
  });

  // Google Chat documents four spaces per nested list level, "*" or "-" bullets
  // and headings up to "###". AI steps often write other valid Markdown.
  const toChatMarkdown = (markdown: string): string => {
    let inCodeBlock = false;
    let indents: number[] = [];

    return markdown
      .split(/\r?\n/)
      .map((line) => {
        if (/^\s*(```|~~~)/.test(line)) {
          inCodeBlock = !inCodeBlock;
          return line;
        }
        if (inCodeBlock) {
          return line;
        }

        const item = line.match(/^(\s*)([-*+]|\d+[.)])\s+(\S.*)$/);
        if (!item) {
          // Unindented text ends the list
          if (/^\S/.test(line)) {
            indents = [];
          }
          return line.replace(/^#{4,6}(?=\s)/, "###");
        }

        const [, space, marker, content] = item;
        const indent = space.replace(/\t/g, "    ").length;
        indents = indents.filter((parent) => parent + 2 <= indent);
        const level = indents.length;
        indents.push(indent);
        return `${" ".repeat(level * 4)}${marker === "+" ? "-" : marker} ${content}`;
      })
      .join("\n");
  };

  const webhookUrl = credentials.GOOGLE_CHAT_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    return fail(
      "GOOGLE_CHAT_WEBHOOK_URL is not configured. Please add it in Project Integrations."
    );
  }

  // Never put the URL in an error, because it contains the webhook's token
  const url = URL.canParse(webhookUrl) ? new URL(webhookUrl) : null;
  if (url?.origin !== "https://chat.googleapis.com") {
    return fail(
      "GOOGLE_CHAT_WEBHOOK_URL is not a Google Chat webhook URL. Copy the full URL from the space's webhook settings."
    );
  }

  if (!input.message?.trim()) {
    return fail("Message is required");
  }

  const threadKey = input.threadKey?.trim();
  if (threadKey) {
    // Without this option Google ignores the thread key
    url.searchParams.set(
      "messageReplyOption",
      "REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD"
    );
  }

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        text: toChatMarkdown(input.message),
        // Webhooks otherwise use Chat's older syntax, without headings or **bold**
        markupSyntax: "MARKUP_SYNTAX_MARKDOWN",
        ...(threadKey ? { thread: { threadKey } } : {}),
      }),
    });
    const result = (await response.json().catch(() => ({}))) as ChatResponse;

    if (!response.ok) {
      return fail(
        `Failed to send Google Chat message: ${result.error?.message || `HTTP ${response.status}`}`
      );
    }

    return {
      success: true,
      data: {
        messageName: result.name || "",
        threadName: result.thread?.name || "",
      },
    };
  } catch (error) {
    return fail(
      `Failed to send Google Chat message: ${getErrorMessage(error)}`
    );
  }
}

/**
 * App entry point - fetches credentials and wraps with logging
 */
export async function postMessageStep(
  input: PostMessageInput
): Promise<PostMessageResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
postMessageStep.maxRetries = 0;

export const _integrationType = "google-chat";
