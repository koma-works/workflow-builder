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
        text: input.message,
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
