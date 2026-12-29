import {
  APICallError,
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  RetryError,
  safeValidateUIMessages,
  streamText,
  toUIMessageStream,
} from "ai";
import {
  type AgentFailure,
  type AgentMessage,
  AUTONOMY_LEVELS,
  type Autonomy,
  DEFAULT_AUTONOMY,
} from "@/lib/agent/agent-shared";
import { canvasSchema } from "@/lib/agent/canvas-changes";
import { getClientTools } from "@/lib/agent/client-tools";
import { getInstructions } from "@/lib/agent/instructions";
import { createServerTools } from "@/lib/agent/server-tools";
import { auth } from "@/lib/auth";
import {
  canCreateWorkflows,
  getGroupById,
  resolveActiveGroupId,
} from "@/lib/db/groups";

export const maxDuration = 300;

const MODEL = "anthropic/claude-opus-5.5";
const MAX_STEPS = 12;
const MAX_BODY_LENGTH = 2_000_000;

function fail(failure: AgentFailure, status: number): Response {
  return new Response(JSON.stringify(failure), { status });
}

function getStatusCode(error: unknown): number | undefined {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  if (APICallError.isInstance(cause)) {
    return cause.statusCode;
  }
  // Errors of the AI Gateway have it too, but share no exported class
  const { statusCode } = (cause ?? {}) as { statusCode?: unknown };
  return typeof statusCode === "number" ? statusCode : undefined;
}

/** Says what went wrong without details of the server */
function describeFailure(error: unknown): AgentFailure {
  console.error("[Agent] The answer failed:", error);
  const status = getStatusCode(error);
  const code = status ? `AI Gateway, HTTP ${status}` : undefined;
  if (status === 401 || status === 403) {
    return {
      title: "The agent can't reach its AI model",
      reason:
        "The AI Gateway key of this server is missing or not valid. Whoever runs the server has to set AI_GATEWAY_API_KEY.",
      kind: "error",
      code,
    };
  }
  if (status === 402) {
    return {
      title: "The AI credits are used up",
      reason:
        "The agent works again once this server's AI Gateway has credits.",
      kind: "limit",
      code,
    };
  }
  if (status === 429) {
    return {
      title: "Too many questions at once",
      reason: "The AI model has reached its limit. Try again in a minute.",
      kind: "limit",
      code,
    };
  }
  return {
    title: "The answer stopped part-way",
    reason: "Something went wrong between this server and the AI model.",
    kind: "error",
    code,
  };
}

function parseTimeZone(value: unknown): string {
  try {
    const timeZone = String(value);
    new Intl.DateTimeFormat("en", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

function parseAutonomy(value: unknown): Autonomy {
  return AUTONOMY_LEVELS.find((level) => level === value) ?? DEFAULT_AUTONOMY;
}

/**
 * POST /api/agent
 * Answers the chat. The server's own tools only read. Tools that change
 * something are run by the page, through the same API routes as its buttons.
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return fail(
      {
        title: "You are signed out",
        reason: "Sign in again to go on with this chat.",
        kind: "error",
        isSignedOut: true,
      },
      401
    );
  }

  const text = await request.text();
  if (text.length > MAX_BODY_LENGTH) {
    return fail(
      {
        title: "This chat is too long",
        reason: "Start a new chat to go on.",
        kind: "limit",
      },
      413
    );
  }

  try {
    const body = JSON.parse(text);
    const validation = await safeValidateUIMessages<AgentMessage>({
      messages: body.messages,
    });
    if (
      !validation.success ||
      validation.data.some(({ role }) => role === "system")
    ) {
      return fail(
        {
          title: "This chat can't be read",
          reason: "Start a new chat to go on.",
          kind: "error",
        },
        400
      );
    }
    const messages = validation.data;

    const userId = session.user.id;
    const activeGroupId = await resolveActiveGroupId(userId);
    const group = activeGroupId ? await getGroupById(activeGroupId) : null;
    // A member can only look, whatever they set
    const isReadOnly = !(await canCreateWorkflows(userId));
    const autonomy = isReadOnly ? "look" : parseAutonomy(body.autonomy);
    const tools = {
      ...createServerTools({ userId, activeGroupId }),
      ...getClientTools(autonomy),
    };

    const result = streamText({
      model: MODEL,
      instructions: getInstructions({
        autonomy,
        isReadOnly,
        timeZone: parseTimeZone(body.timeZone),
        groupName: group?.name,
        messages,
        canvas: canvasSchema.safeParse(body.canvas).data,
      }),
      messages: await convertToModelMessages(messages, {
        tools,
        // A stopped answer can leave a tool call without a result
        ignoreIncompleteToolCalls: true,
      }),
      tools,
      stopWhen: isStepCount(MAX_STEPS),
      // The last step has to answer with what it found
      prepareStep: ({ stepNumber }) =>
        stepNumber === MAX_STEPS - 1 ? { toolChoice: "none" } : undefined,
      abortSignal: request.signal,
    });

    return createUIMessageStreamResponse({
      stream: toUIMessageStream<typeof tools, AgentMessage>({
        stream: result.stream,
        tools,
        originalMessages: messages,
        sendReasoning: false,
        messageMetadata: ({ part }) =>
          part.type === "finish"
            ? { finishReason: part.finishReason }
            : undefined,
        onError: (error) => JSON.stringify(describeFailure(error)),
      }),
    });
  } catch (error) {
    return fail(describeFailure(error), 500);
  }
}
