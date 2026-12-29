/** The chat with Claude in the open folder. Kept while the app is open */
import { useSyncExternalStore } from "react";
import { getErrorMessage } from "@/lib/utils";
import { backend } from "./backend";
import type { ApprovalRequest, FailureKind, FromHelper } from "./protocol";

export type Step = {
  id: string;
  label: string;
  /** What came out of it. Undefined while it runs */
  detail?: string;
  isError?: boolean;
};

export type Block =
  | { type: "text"; text: string }
  | { type: "steps"; steps: Step[] };

export type ChatMessage =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "agent"; blocks: Block[]; isStopped: boolean };

type AgentMessage = Extract<ChatMessage, { role: "agent" }>;

export type ChatState = {
  messages: ChatMessage[];
  approvals: ApprovalRequest[];
  isWorking: boolean;
  failure: { kind: FailureKind; code?: string } | null;
  costUsd: number;
};

const EMPTY: ChatState = {
  messages: [],
  approvals: [],
  isWorking: false,
  failure: null,
  costUsd: 0,
};

let state = EMPTY;
let isRunning = false;
/** Counts the chats, so that late messages of an ended one are left out */
let chatNumber = 0;
const listeners = new Set<() => void>();

function update(changes: Partial<ChatState>) {
  state = { ...state, ...changes };
  for (const listener of listeners) {
    listener();
  }
}

function updateAnswer(change: (answer: AgentMessage) => AgentMessage) {
  const last = state.messages.at(-1);
  const answer: AgentMessage =
    last?.role === "agent"
      ? last
      : {
          id: state.messages.length,
          role: "agent",
          blocks: [],
          isStopped: false,
        };
  const earlier =
    last === answer ? state.messages.slice(0, -1) : state.messages;
  update({ messages: [...earlier, change(answer)] });
}

function addText(blocks: Block[], text: string): Block[] {
  const last = blocks.at(-1);
  return last?.type === "text"
    ? [...blocks.slice(0, -1), { type: "text", text: last.text + text }]
    : [...blocks, { type: "text", text }];
}

function addStep(blocks: Block[], step: Step): Block[] {
  const last = blocks.at(-1);
  return last?.type === "steps"
    ? [...blocks.slice(0, -1), { type: "steps", steps: [...last.steps, step] }]
    : [...blocks, { type: "steps", steps: [step] }];
}

function changeSteps(blocks: Block[], change: (step: Step) => Step): Block[] {
  return blocks.map((block) =>
    block.type === "steps"
      ? { ...block, steps: block.steps.map(change) }
      : block
  );
}

function closeApproval(id: string) {
  update({ approvals: state.approvals.filter((item) => item.id !== id) });
}

function handleMessage(message: FromHelper) {
  switch (message.type) {
    case "text":
      updateAnswer((answer) => ({
        ...answer,
        blocks: addText(answer.blocks, message.text),
      }));
      break;
    case "step":
      updateAnswer((answer) => ({
        ...answer,
        blocks: addStep(answer.blocks, {
          id: message.id,
          label: message.label,
        }),
      }));
      break;
    case "step-done":
      updateAnswer((answer) => ({
        ...answer,
        blocks: changeSteps(answer.blocks, (step) =>
          step.id === message.id
            ? { ...step, detail: message.detail, isError: message.isError }
            : step
        ),
      }));
      break;
    case "approval":
      update({ approvals: [...state.approvals, message.request] });
      break;
    case "approval-closed":
      closeApproval(message.id);
      break;
    case "failed":
      update({ failure: { kind: message.kind, code: message.code } });
      break;
    case "done":
      if (message.isStopped) {
        updateAnswer((answer) => ({ ...answer, isStopped: true }));
      }
      update({ isWorking: false, approvals: [], costUsd: message.costUsd });
      break;
    default:
      isRunning = false;
      update({
        isWorking: false,
        approvals: [],
        failure: state.isWorking
          ? (state.failure ?? { kind: "other" })
          : state.failure,
      });
  }
}

async function start() {
  chatNumber += 1;
  const number = chatNumber;
  await backend.startChat((message) => {
    if (number === chatNumber) {
      handleMessage(message);
    }
  });
  isRunning = true;
}

export const chat = {
  send: async (text: string) => {
    update({
      messages: [
        ...state.messages,
        { id: state.messages.length, role: "user", text },
      ],
      isWorking: true,
      failure: null,
    });
    try {
      if (!isRunning) {
        await start();
      }
      await backend.send({ type: "send", text });
    } catch (error) {
      update({
        isWorking: false,
        failure: { kind: "other", code: getErrorMessage(error) },
      });
    }
  },
  stop: () => {
    backend.send({ type: "stop" });
  },
  answer: (id: string, isAllowed: boolean) => {
    closeApproval(id);
    backend.send({ type: "answer", id, isAllowed });
  },
  /** Forgets the chat. The next message starts a new one */
  reset: () => {
    chatNumber += 1;
    isRunning = false;
    update(EMPTY);
  },
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useChat(): ChatState {
  return useSyncExternalStore(subscribe, () => state);
}
