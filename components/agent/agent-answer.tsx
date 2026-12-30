"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { AiError } from "@/components/ai-error";
import { Citations } from "@/components/citations";
import { FeedbackButtons } from "@/components/feedback-buttons";
import { PlanPreview } from "@/components/plan-preview";
import {
  StreamingResponse,
  type StreamStatus,
} from "@/components/streaming-response";
import { type ThinkingStep, ThinkingSteps } from "@/components/thinking-steps";
import { Button } from "@/components/ui/button";
import type { AgentChat } from "@/lib/agent/agent-chat-store";
import type {
  AgentMessage,
  AgentPart,
  AgentSource,
  ChangeWorkflowPart,
  OnboardingPart,
  ProposePlanPart,
  ReadResult,
  StartWorkflowPart,
} from "@/lib/agent/agent-shared";
import { hideCitations, parseCitations } from "@/lib/agent/cite";
import { onboardingTools } from "@/lib/agent/onboarding";
import { OnboardingCard } from "./onboarding-cards";
import { StartedWorkflows } from "./started-workflows";
import { WorkflowChange } from "./workflow-change";

const BAD_REASONS = [
  "Not what I asked",
  "Wrong or made up",
  "Out of date",
  "Too long",
  "Too short",
];

/** Labels while reading, and what they become when the name is known */
const LOOKUP_LABELS = {
  "tool-list_workflows": "Looking at your workflows",
  "tool-get_workflow": "Reading a workflow",
  "tool-list_runs": "Looking at the runs",
  "tool-get_run": "Reading what a run did",
  "tool-search_saved_tickets": "Searching the saved tickets",
  "tool-list_projects": "Looking at your projects",
  "tool-search_jira_tickets": "Searching Jira",
  "tool-get_onboarding_status": "Looking at what is set up already",
} as const;

type LookupType = keyof typeof LOOKUP_LABELS;
type LookupPart = Extract<AgentPart, { type: LookupType }>;

type Block =
  | { type: "lookups"; parts: LookupPart[] }
  | { type: "text"; text: string }
  | { type: "plan"; part: ProposePlanPart }
  | { type: "change"; part: ChangeWorkflowPart }
  | { type: "card"; part: OnboardingPart }
  | { type: "starts"; parts: StartWorkflowPart[] };

function isLookup(part: AgentPart): part is LookupPart {
  return part.type in LOOKUP_LABELS;
}

function isOnboarding(part: AgentPart): part is OnboardingPart {
  return (
    part.type.startsWith("tool-") &&
    part.type.slice("tool-".length) in onboardingTools
  );
}

function toBlock(part: AgentPart): Block | null {
  if (part.type === "text") {
    return { type: "text", text: part.text };
  }
  if (isLookup(part)) {
    return { type: "lookups", parts: [part] };
  }
  if (part.type === "tool-propose_plan") {
    return { type: "plan", part };
  }
  if (part.type === "tool-change_workflow") {
    return { type: "change", part };
  }
  if (isOnboarding(part)) {
    return { type: "card", part };
  }
  return part.type === "tool-start_workflow"
    ? { type: "starts", parts: [part] }
    : null;
}

/** Adds the next block to the one before when they belong together */
function mergeBlocks(last: Block | undefined, next: Block): boolean {
  if (last?.type === "text" && next.type === "text") {
    last.text += next.text;
    return true;
  }
  if (last?.type === "lookups" && next.type === "lookups") {
    last.parts.push(...next.parts);
    return true;
  }
  if (last?.type === "starts" && next.type === "starts") {
    last.parts.push(...next.parts);
    return true;
  }
  return false;
}

/** What to show of an answer, in the order it came */
function toBlocks(parts: AgentPart[]): Block[] {
  const blocks: Block[] = [];
  for (const part of parts) {
    const block = toBlock(part);
    const isEmpty = block?.type === "text" && block.text.trim() === "";
    if (block && !isEmpty && !mergeBlocks(blocks.at(-1), block)) {
      blocks.push(block);
    }
  }
  return blocks;
}

function getBlockKey(block: Block, index: number): string {
  if (block.type === "text") {
    return `text-${index}`;
  }
  return "part" in block
    ? block.part.toolCallId
    : block.parts[0].toolCallId;
}

function isAnswered(part: LookupPart): boolean {
  return part.state === "output-available" || part.state === "output-error";
}

function describeResult({ data, sources }: ReadResult): string {
  if (typeof data === "object" && data && "error" in data) {
    return String(data.error);
  }
  if (sources.length === 0) {
    return Array.isArray(data) ? `${data.length} found` : "Nothing found";
  }
  const titles = [...new Set(sources.map(({ title }) => title))];
  const shown = titles.slice(0, 8).join(", ");
  return titles.length > 8 ? `${shown} and ${titles.length - 8} more` : shown;
}

function toThinkingStep(part: LookupPart): ThinkingStep {
  const label = LOOKUP_LABELS[part.type];
  if (part.state !== "output-available") {
    return {
      label,
      detail: part.state === "output-error" ? "This didn't work" : undefined,
    };
  }
  const [source] = part.output.sources;
  const isOne =
    part.type === "tool-get_workflow" || part.type === "tool-get_run";
  // It has no sources to count, so that would say that nothing was found
  const hasDetail =
    part.type !== "tool-get_onboarding_status" ||
    "error" in (part.output.data as object);
  return {
    label: isOne && source ? `Reading ${source.title}` : label,
    detail: hasDetail ? describeResult(part.output) : undefined,
  };
}

function CopyButton({ text }: { text: string }) {
  const [isCopied, setIsCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };
  return (
    <Button
      aria-label={isCopied ? "Copied" : "Copy answer"}
      className="text-muted-foreground"
      onClick={copy}
      size="icon"
      variant="ghost"
    >
      {isCopied ? <Check /> : <Copy />}
    </Button>
  );
}

function AnswerText({
  text,
  status,
  sources,
  actions,
  chat,
}: {
  text: string;
  status: StreamStatus;
  sources: Map<string, AgentSource>;
  actions?: React.ReactNode;
  chat: AgentChat;
}) {
  const cited = parseCitations(text, sources);
  const hasCitations = cited.segments.some(
    ({ source, ungrounded }) => source || ungrounded
  );
  if (status === "done" && hasCitations) {
    return (
      <div>
        <Citations {...cited} className="whitespace-pre-wrap break-words" />
        {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
      </div>
    );
  }
  return (
    <StreamingResponse
      actions={actions}
      className="break-words"
      onContinue={chat.resume}
      onStop={chat.stop}
      status={status}
      text={hideCitations(text)}
    />
  );
}

/** How many steps of the newest plan are ticked, and whether it goes on */
function PlanBlock({
  part,
  message,
  chat,
  isActive,
}: {
  part: ProposePlanPart;
  message: AgentMessage;
  chat: AgentChat;
  isActive: boolean;
}) {
  if (part.state !== "input-available" && part.state !== "output-available") {
    return null;
  }
  const { goal, steps, uses } = part.input;
  const output = part.state === "output-available" ? part.output : null;
  if (output?.status === "declined") {
    return (
      <p className="text-muted-foreground text-sm">Plan not started: {goal}</p>
    );
  }

  const later = message.parts.slice(message.parts.indexOf(part));
  const done = Math.max(
    0,
    ...later.map((item) =>
      item.type === "tool-complete_plan_step" &&
      item.state === "output-available"
        ? item.output.step
        : 0
    )
  );
  const shown = output?.steps ?? steps;
  const getStatus = () => {
    if (!output) {
      return "review";
    }
    if (done >= shown.length) {
      return "done";
    }
    return isActive ? "running" : "stopped";
  };
  return (
    <PlanPreview
      current={Math.min(done, shown.length)}
      goal={goal}
      // The steps can change when the person starts the plan
      key={output ? "started" : "review"}
      onDoItMyself={() => chat.answerPlan(part.toolCallId, null)}
      onStart={(edited) =>
        chat.answerPlan(
          part.toolCallId,
          edited.map(({ text }) => text)
        )
      }
      status={getStatus()}
      steps={shown.map((text, index) => ({ id: String(index), text }))}
      uses={uses}
    />
  );
}

function getTextStatus(isLive: boolean, isStopped: boolean): StreamStatus {
  if (isLive) {
    return "streaming";
  }
  return isStopped ? "stopped" : "done";
}

/** One answer of the agent: what it looked up, said, planned and started */
export function AgentAnswer({
  message,
  chat,
  sources,
  isLast,
  isLive,
  isStopped,
  hasFailed,
  announce,
  onAsk,
}: {
  message: AgentMessage;
  chat: AgentChat;
  sources: Map<string, AgentSource>;
  isLast: boolean;
  /** The answer is being written */
  isLive: boolean;
  isStopped: boolean;
  hasFailed: boolean;
  announce: (message: string) => void;
  onAsk: (question: string) => void;
}) {
  const blocks = toBlocks(message.parts);
  const lastBlock = blocks.at(-1);
  const isWaitingForPerson =
    isLast &&
    message.parts.some(
      (part) =>
        part.type === "tool-start_workflow" && part.state === "input-available"
    );
  const isRefused = message.metadata?.finishReason === "content-filter";
  const allText = blocks
    .map((block) => (block.type === "text" ? hideCitations(block.text) : ""))
    .filter(Boolean)
    .join("\n\n");

  const actions = !(isLive || hasFailed) && (
    <div className="flex items-start gap-1">
      <CopyButton text={allText} />
      <FeedbackButtons
        // Nothing else is ever sent
        allowShareChat={false}
        badReasons={BAD_REASONS}
        onSubmit={(feedback) => chat.setFeedback(message.id, feedback)}
      />
    </div>
  );

  return (
    <div className="space-y-4">
      <span className="sr-only">Agent:</span>
      {blocks.map((block, index) => {
        const isLastBlock = block === lastBlock;
        const key = getBlockKey(block, index);
        if (block.type === "lookups") {
          const firstOpen = block.parts.findIndex((part) => !isAnswered(part));
          return (
            <ThinkingSteps
              current={
                isLive && firstOpen !== -1 ? firstOpen : block.parts.length
              }
              key={key}
              steps={block.parts.map(toThinkingStep)}
            />
          );
        }
        if (block.type === "text") {
          return (
            <AnswerText
              actions={isLastBlock && actions}
              chat={chat}
              key={key}
              sources={sources}
              status={getTextStatus(
                isLive && isLastBlock,
                isStopped && isLastBlock
              )}
              text={block.text}
            />
          );
        }
        if (block.type === "plan") {
          return (
            <PlanBlock
              chat={chat}
              isActive={isLive || isWaitingForPerson}
              key={key}
              message={message}
              part={block.part}
            />
          );
        }
        if (block.type === "change") {
          return (
            <WorkflowChange
              isActive={isLast && !isStopped && !hasFailed}
              key={key}
              part={block.part}
            />
          );
        }
        if (block.type === "card") {
          return (
            <OnboardingCard
              announce={announce}
              chat={chat}
              isLive={isLive}
              key={key}
              part={block.part}
            />
          );
        }
        return (
          <StartedWorkflows
            announce={announce}
            chat={chat}
            isLive={isLive}
            key={key}
            onAsk={onAsk}
            parts={block.parts}
          />
        );
      })}
      {/* Keeps Stop within reach while the agent works between its texts */}
      {(isLive || isStopped) && lastBlock?.type !== "text" && (
        <StreamingResponse
          onContinue={chat.resume}
          onStop={chat.stop}
          status={isLive ? "waiting" : "stopped"}
          text=""
        />
      )}
      {isRefused && (
        <AiError
          kind="refusal"
          primary={{ label: "New chat", onClick: () => chat.reset() }}
          reason="The AI model declined this question. Asking it in another way can help."
          title="The agent won't answer this"
        />
      )}
    </div>
  );
}
