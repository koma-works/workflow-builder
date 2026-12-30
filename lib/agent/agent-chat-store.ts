"use client";

import {
  AbstractChat,
  type ChatState,
  type ChatStatus,
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai";
import type { FeedbackPayload } from "@/components/feedback-buttons";
import { api } from "@/lib/api-client";
import type { ApprovalDecision } from "@/lib/approval-shared";
import { getErrorMessage } from "@/lib/utils";
import {
  type AgentMessage,
  type AgentPart,
  type AgentRequest,
  AUTONOMY_LEVELS,
  type Autonomy,
  type ChangeWorkflowPart,
  DEFAULT_AUTONOMY,
  type StartWorkflowPart,
} from "./agent-shared";
import type { CanvasChange } from "./canvas-changes";
import type { CanvasEditor } from "./canvas-editor";
import { isClientToolPart } from "./client-tools";
import type { OnboardingOutput, OnboardingToolName } from "./onboarding";
import { applyInputEdits } from "./start-request";

const CONTINUE_PROMPT = "Continue";
const MAX_FAILED_CHANGES = 2;

export type AgentChatSnapshot = {
  messages: AgentMessage[];
  status: ChatStatus;
  error: Error | undefined;
  /** The person stopped the last answer */
  isStopped: boolean;
  autonomy: Autonomy;
};

/** What stays when the page is loaded again, for as long as the tab is open */
type SavedChat = {
  messages: AgentMessage[];
  /** Calls whose workflow was being started when this was saved */
  startingIds: string[];
};

/** Holds the chat and tells the page about each change */
class AgentChatState implements ChatState<AgentMessage> {
  private readonly listeners = new Set<() => void>();
  private value: AgentChatSnapshot;

  constructor(messages: AgentMessage[], autonomy: Autonomy) {
    this.value = {
      messages,
      status: "ready",
      error: undefined,
      // The page was closed before the answer to the last message came
      isStopped: messages.at(-1)?.role === "user",
      autonomy,
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.value;

  update(changes: Partial<AgentChatSnapshot>) {
    this.value = { ...this.value, ...changes };
    for (const listener of this.listeners) {
      listener();
    }
  }

  get status() {
    return this.value.status;
  }
  set status(status) {
    this.update({ status });
  }

  get error() {
    return this.value.error;
  }
  set error(error) {
    this.update({ error });
  }

  get messages() {
    return this.value.messages;
  }
  set messages(messages) {
    this.update({ messages });
  }

  pushMessage = (message: AgentMessage) => {
    this.messages = [...this.messages, message];
  };

  popMessage = () => {
    this.messages = this.messages.slice(0, -1);
  };

  replaceMessage = (index: number, message: AgentMessage) => {
    // A copy, because the chat goes on changing the message it streams into
    this.messages = this.messages.with(index, this.snapshot(message));
  };

  snapshot = <T>(value: T): T => structuredClone(value);
}

function isOpenClientCall(part: AgentPart): boolean {
  return (
    isClientToolPart(part.type) &&
    "state" in part &&
    part.state === "input-available"
  );
}

export function isOpenStart(part: AgentPart): part is StartWorkflowPart {
  return part.type === "tool-start_workflow" && isOpenClientCall(part);
}

function isOpenChange(part: AgentPart): part is ChangeWorkflowPart {
  return part.type === "tool-change_workflow" && isOpenClientCall(part);
}

/** The agent writes a change to the canvas, so the person shouldn't edit it */
export function isChangingCanvas({
  messages,
  status,
}: Pick<AgentChatSnapshot, "messages" | "status">): boolean {
  const part = messages.at(-1)?.parts.at(-1);
  return (
    isWorking(status) &&
    part?.type === "tool-change_workflow" &&
    (part.state === "input-streaming" || part.state === "input-available")
  );
}

/** The answer is being written, or about to be */
export function isWorking(status: ChatStatus): boolean {
  return status === "submitted" || status === "streaming";
}

/** The agent asked for a yes, or showed a card of the project setup */
export function isWaitingForPerson(messages: AgentMessage[]): boolean {
  return (
    messages
      .at(-1)
      ?.parts.some((part) => isOpenClientCall(part) && !isOpenChange(part)) ??
    false
  );
}

/** Answers calls that nobody will answer any more, so the chat can go on */
function closeOpenCalls(
  messages: AgentMessage[],
  getReason: (toolCallId: string) => string
): AgentMessage[] {
  return messages.map((message) =>
    message.parts.some(isOpenClientCall)
      ? {
          ...message,
          parts: message.parts.map((part) =>
            isOpenClientCall(part) && "toolCallId" in part
              ? ({
                  ...part,
                  state: "output-available",
                  output: {
                    status: "declined",
                    reason: getReason(part.toolCallId),
                  },
                } as AgentPart)
              : part
          ),
        }
      : message
  );
}

/**
 * Only an answer to one of the page's own tools sends the chat again. The
 * server already went on after its own tools.
 */
function shouldGoOn({ messages }: { messages: AgentMessage[] }): boolean {
  const parts = messages.at(-1)?.parts ?? [];
  const lastStep = parts.slice(
    parts.findLastIndex(({ type }) => type === "step-start") + 1
  );
  return (
    lastStep.some(({ type }) => isClientToolPart(type)) &&
    lastAssistantMessageIsCompleteWithToolCalls({ messages })
  );
}

function readStorage<T>(storage: Storage, key: string): T | null {
  try {
    return JSON.parse(storage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function writeStorage(storage: Storage, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch (error) {
    // The chat still works, it only won't survive a reload
    console.warn("Couldn't save the chat:", error);
  }
}

export class AgentChat extends AbstractChat<AgentMessage> {
  readonly store: AgentChatState;
  private readonly chatKey: string;
  private readonly autonomyKey: string;
  private startingIds: string[] = [];
  private editor: CanvasEditor | undefined;

  constructor(userId: string) {
    const chatKey = `agent-chat:${userId}`;
    const autonomyKey = `agent-autonomy:${userId}`;
    const saved = readStorage<SavedChat>(sessionStorage, chatKey);
    const savedAutonomy = readStorage<Autonomy>(localStorage, autonomyKey);
    // A call that was being started may have started, so it must not run again.
    // The others can still be answered.
    const startingIds = saved?.startingIds ?? [];
    const messages = (saved?.messages ?? []).map((message) =>
      message.parts.some(
        (part) =>
          isOpenChange(part) ||
          (isOpenStart(part) && startingIds.includes(part.toolCallId))
      )
        ? closeOpenCalls(
            [message],
            () =>
              "The page was loaded again meanwhile. Look at the runs or the canvas to see if it was done"
          )[0]
        : message
    );
    const store = new AgentChatState(
      messages,
      AUTONOMY_LEVELS.find((level) => level === savedAutonomy) ??
        DEFAULT_AUTONOMY
    );

    super({
      state: store,
      transport: new DefaultChatTransport({
        api: "/api/agent",
        prepareSendMessagesRequest: ({ messages: sent }) => ({
          body: {
            messages: sent,
            autonomy: store.getSnapshot().autonomy,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            canvas: this.editor?.read(),
          } satisfies AgentRequest,
        }),
      }),
      sendAutomaticallyWhen: shouldGoOn,
      onFinish: ({ isAbort, isError }) => this.handleFinish(isAbort, isError),
    });
    this.store = store;
    this.chatKey = chatKey;
    this.autonomyKey = autonomyKey;
  }

  private save() {
    writeStorage(sessionStorage, this.chatKey, {
      messages: this.messages,
      startingIds: this.startingIds,
    } satisfies SavedChat);
  }

  private handleFinish(isAbort: boolean, isError: boolean) {
    if (isAbort) {
      this.messages = closeOpenCalls(
        this.messages,
        () => "The person stopped the answer"
      );
      this.store.update({ isStopped: true });
    }
    this.save();
    if (!(isAbort || isError)) {
      this.makeChanges();
    }
    if (
      !(isAbort || isError) &&
      this.store.getSnapshot().autonomy === "alone"
    ) {
      const ids = this.getOpenStarts().map(({ toolCallId }) => toolCallId);
      this.answerStarts({ approvedIds: ids, edits: {} }, "agent");
    }
  }

  private getOpenStarts(): StartWorkflowPart[] {
    return this.messages.at(-1)?.parts.filter(isOpenStart) ?? [];
  }

  /** Gives the agent the canvas of the page. Returns how to take it away */
  connectEditor = (editor: CanvasEditor) => {
    this.editor = editor;
    return () => {
      if (this.editor === editor) {
        this.editor = undefined;
      }
    };
  };

  /** Makes the changes to the canvas that the last answer asked for */
  private async makeChanges() {
    const parts = this.messages.at(-1)?.parts ?? [];
    const failures = parts.filter(
      (part) =>
        part.type === "tool-change_workflow" &&
        part.state === "output-available" &&
        part.output.status === "failed"
    ).length;
    for (const { toolCallId, input } of parts.filter(isOpenChange)) {
      const output = (await this.editor?.change(
        input?.workflowId ?? "",
        (input?.changes ?? []) as CanvasChange[]
      )) ?? { status: "failed" as const, reason: "No page is open" };
      if (output.status === "failed" && failures >= MAX_FAILED_CHANGES) {
        output.reason += ". Don't try again, tell the person what doesn't work";
      }
      this.addToolOutput({ tool: "change_workflow", toolCallId, output });
    }
    this.save();
  }

  send = async (text: string) => {
    this.messages = closeOpenCalls(
      this.messages,
      () => "The person wrote a new message instead"
    );
    this.store.update({ isStopped: false });
    const answer = this.sendMessage({ text });
    this.save();
    await answer;
  };

  /** Goes on after a stop or a failure, without losing what was done */
  resume = async () => {
    // An answer that broke off before it said or did anything
    if (
      this.messages.at(-1)?.parts.every(({ type }) => type === "step-start")
    ) {
      this.messages = this.messages.slice(0, -1);
    }
    const last = this.messages.at(-1);
    const lastPart = last?.parts.at(-1);
    const isReady =
      last?.role === "user" ||
      (lastPart && "output" in lastPart && lastPart.output !== undefined);
    if (!isReady) {
      await this.send(CONTINUE_PROMPT);
      return;
    }
    this.store.update({ isStopped: false });
    await this.sendMessage();
  };

  reset = async () => {
    await this.stop();
    this.messages = [];
    this.startingIds = [];
    this.clearError();
    this.store.update({ isStopped: false });
    this.save();
  };

  setAutonomy = (autonomy: Autonomy) => {
    this.store.update({ autonomy });
    writeStorage(localStorage, this.autonomyKey, autonomy);
  };

  setFeedback = (
    messageId: string,
    { rating, reasons, note }: FeedbackPayload
  ) => {
    this.messages = this.messages.map((message) =>
      message.id === messageId
        ? {
            ...message,
            metadata: {
              ...message.metadata,
              feedback: { rating, reasons, note },
            },
          }
        : message
    );
    this.save();
  };

  answerPlan = (toolCallId: string, steps: string[] | null) => {
    this.addToolOutput({
      tool: "propose_plan",
      toolCallId,
      output: steps
        ? { status: "approved", steps }
        : { status: "declined", reason: "The person will do it themselves" },
    });
    this.save();
  };

  /**
   * Answers a card of the project setup. Does nothing when the card was closed
   * while it saved, because the agent already went on without it.
   */
  answerCard = <Name extends OnboardingToolName>(
    tool: Name,
    toolCallId: string,
    output: OnboardingOutput<Name> | { status: "declined"; reason: string }
  ) => {
    const isOpen = this.messages
      .at(-1)
      ?.parts.some(
        (part) =>
          isOpenClientCall(part) &&
          "toolCallId" in part &&
          part.toolCallId === toolCallId
      );
    if (!isOpen) {
      return;
    }
    this.addToolOutput({ tool, toolCallId, output } as Parameters<
      typeof this.addToolOutput
    >[0]);
    this.save();
  };

  /** Marks a start as impossible, for example because the workflow is gone */
  failStart = (toolCallId: string, reason: string) => {
    this.addToolOutput({
      tool: "start_workflow",
      toolCallId,
      output: { status: "failed", reason },
    });
    this.save();
  };

  /** Starts the approved workflows and tells the agent about all of them */
  answerStarts = async (
    { approvedIds, edits }: ApprovalDecision,
    startedBy: "agent" | "person"
  ) => {
    const calls = this.getOpenStarts().filter(
      ({ toolCallId }) => !this.startingIds.includes(toolCallId)
    );
    if (calls.length === 0) {
      return;
    }
    const inputs = new Map(
      calls.map(({ toolCallId, input }) => [
        toolCallId,
        applyInputEdits(input?.input ?? {}, edits[toolCallId]),
      ])
    );
    this.startingIds = calls.map(({ toolCallId }) => toolCallId);
    this.save();

    const outputs = await Promise.all(
      calls.map(async ({ toolCallId, input }) => ({
        toolCallId,
        output: approvedIds.includes(toolCallId)
          ? await startWorkflow(
              input?.workflowId ?? "",
              inputs.get(toolCallId) ?? {},
              startedBy
            )
          : ({
              status: "declined",
              reason: "The person said no",
            } as const),
      }))
    );
    for (const { toolCallId, output } of outputs) {
      this.addToolOutput({ tool: "start_workflow", toolCallId, output });
    }
    this.startingIds = [];
    this.save();
  };
}

async function startWorkflow(
  workflowId: string,
  input: Record<string, unknown>,
  startedBy: "agent" | "person"
) {
  try {
    const { name } = await api.workflow.getById(workflowId);
    const { executionId } = await api.workflow.execute(workflowId, input);
    return {
      status: "started",
      runId: executionId,
      workflowName: name,
      input,
      startedBy,
      startedAt: new Date().toISOString(),
    } as const;
  } catch (error) {
    return { status: "failed", reason: getErrorMessage(error) } as const;
  }
}

// Kept outside the page, so an answer goes on while the person looks elsewhere
const chats = new Map<string, AgentChat>();

export function getAgentChat(userId: string): AgentChat {
  const chat = chats.get(userId) ?? new AgentChat(userId);
  chats.set(userId, chat);
  return chat;
}
