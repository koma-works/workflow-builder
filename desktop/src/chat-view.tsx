import { ArrowUp } from "lucide-react";
import {
  type KeyboardEvent,
  type RefObject,
  type SyntheticEvent,
  useRef,
  useState,
} from "react";
import { AiError } from "@/components/ai-error";
import {
  StreamingResponse,
  type StreamStatus,
} from "@/components/streaming-response";
import {
  type SuggestedPrompt,
  SuggestedPrompts,
} from "@/components/suggested-prompts";
import { ThinkingSteps } from "@/components/thinking-steps";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useStickToEnd } from "@/hooks/use-stick-to-end";
import { ApprovalCard } from "./approval-card";
import { type Block, type ChatMessage, chat, useChat } from "./chat-store";
import type { FailureKind } from "./protocol";

const PROMPTS: SuggestedPrompt[] = [
  { label: "What does this project do?", mode: "send" },
  { label: "How do I run this project?", mode: "send" },
  { label: "Review my uncommitted changes", mode: "send" },
  { label: "Find and fix a bug", prompt: "Fix this bug: ", mode: "fill" },
];

const FAILURES: Record<FailureKind, { title: string; reason: string }> = {
  key: {
    title: "Anthropic didn't accept your API key",
    reason: "It may be mistyped, turned off or expired.",
  },
  credits: {
    title: "Your API credits are used up",
    reason: "Add credits in the Claude Console, then try again.",
  },
  limit: {
    title: "Claude is busy",
    reason: "Your account or the model has reached its limit. Wait a minute.",
  },
  refusal: {
    title: "Claude won't answer this",
    reason: "Asking it in another way can help.",
  },
  other: {
    title: "The answer stopped part-way",
    reason: "Something went wrong while Claude was working.",
  },
};

function AnswerBlock({
  block,
  status,
}: {
  block: Block;
  status: StreamStatus;
}) {
  if (block.type === "text") {
    return (
      <StreamingResponse
        className="break-words"
        onContinue={() => chat.send("Continue")}
        onStop={chat.stop}
        status={status}
        text={block.text}
      />
    );
  }
  const firstOpen = block.steps.findIndex(({ detail }) => detail === undefined);
  const isLive = status === "streaming";
  return (
    <ThinkingSteps
      current={isLive && firstOpen !== -1 ? firstOpen : block.steps.length}
      steps={block.steps.map(({ label, detail, isError }) => ({
        label: isError ? `${label} (didn't work)` : label,
        detail: detail && (
          <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words font-mono">
            {detail}
          </pre>
        ),
      }))}
    />
  );
}

function Answer({
  blocks,
  isLive,
  isStopped,
}: {
  blocks: Block[];
  isLive: boolean;
  isStopped: boolean;
}) {
  const getStatus = (isLast: boolean): StreamStatus => {
    if (isLast && isLive) {
      return "streaming";
    }
    return isLast && isStopped ? "stopped" : "done";
  };
  const hasTextLast = blocks.at(-1)?.type === "text";
  return (
    <div className="space-y-4">
      <span className="sr-only">Claude:</span>
      {blocks.map((block, index) => (
        <AnswerBlock
          block={block}
          // biome-ignore lint/suspicious/noArrayIndexKey: blocks are only added
          key={index}
          status={getStatus(index === blocks.length - 1)}
        />
      ))}
      {/* Keeps Stop within reach while Claude works between its texts */}
      {(isLive || isStopped) && !hasTextLast && (
        <StreamingResponse
          onContinue={() => chat.send("Continue")}
          onStop={chat.stop}
          status={isLive ? "waiting" : "stopped"}
          text=""
        />
      )}
    </div>
  );
}

function Message({
  message,
  isLive,
}: {
  message: ChatMessage;
  isLive: boolean;
}) {
  if (message.role === "user") {
    return (
      <li className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-muted px-4 py-2.5 text-sm">
          <span className="sr-only">You: </span>
          {message.text}
        </p>
      </li>
    );
  }
  return (
    <li>
      <Answer
        blocks={message.blocks}
        isLive={isLive}
        isStopped={message.isStopped}
      />
    </li>
  );
}

function Composer({
  text,
  onTextChange,
  onSend,
  isBusy,
  inputRef,
}: {
  text: string;
  onTextChange: (text: string) => void;
  onSend: (text: string) => void;
  isBusy: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const canSend = text.trim() !== "" && !isBusy;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (canSend) {
      onSend(text.trim());
    }
  };
  const submitOnEnter = (event: KeyboardEvent) => {
    // Enter also ends the writing of some characters, for example Japanese
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      submit(event);
    }
  };
  return (
    <form className="relative" onSubmit={submit}>
      <Textarea
        aria-label="Message to Claude"
        autoFocus
        className="max-h-48 min-h-14 resize-none bg-card py-4 pr-14"
        onChange={(event) => onTextChange(event.target.value)}
        onKeyDown={submitOnEnter}
        placeholder="Ask about this folder, or say what to change"
        ref={inputRef}
        rows={1}
        value={text}
      />
      <Button
        aria-label="Send"
        className="absolute right-2.5 bottom-2.5"
        disabled={!canSend}
        size="icon"
        type="submit"
      >
        <ArrowUp />
      </Button>
    </form>
  );
}

export function ChatView({ onChangeKey }: { onChangeKey: () => void }) {
  const { messages, approvals, isWorking, failure, costUsd } = useChat();
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useStickToEnd(scrollRef, endRef, messages, approvals);

  const [approval] = approvals;
  const last = messages.at(-1);

  const send = (message: string) => {
    setText("");
    chat.send(message);
    endRef.current?.scrollIntoView({ block: "end" });
  };

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-4" ref={scrollRef}>
        {messages.length === 0 && (
          <SuggestedPrompts
            inputRef={inputRef}
            onFill={setText}
            onSend={send}
            prompts={PROMPTS}
            scope="Claude reads files in this folder freely. It asks you before each edit, command and web request."
          />
        )}
        <ol className="space-y-8">
          {messages.map((message) => (
            <Message
              isLive={message === last && isWorking && !approval}
              key={message.id}
              message={message}
            />
          ))}
          {last?.role === "user" && isWorking && !approval && (
            <li>
              <Answer blocks={[]} isLive isStopped={false} />
            </li>
          )}
        </ol>
        {failure && (
          <AiError
            className="mt-6"
            code={failure.code}
            kept="This chat is kept."
            kind={failure.kind === "refusal" ? "refusal" : "error"}
            primary={
              failure.kind === "key"
                ? { label: "Change key", onClick: onChangeKey }
                : { label: "Continue", onClick: () => send("Continue") }
            }
            secondary={{ label: "New chat", onClick: chat.reset }}
            {...FAILURES[failure.kind]}
          />
        )}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 space-y-3 border-t p-4">
        {approval && (
          <>
            <ApprovalCard
              key={approval.id}
              more={approvals.length - 1}
              onAnswer={(isAllowed) => chat.answer(approval.id, isAllowed)}
              request={approval}
            />
            <Button onClick={chat.stop} size="sm" variant="ghost">
              Stop the answer
            </Button>
          </>
        )}
        <Composer
          inputRef={inputRef}
          isBusy={isWorking}
          onSend={send}
          onTextChange={setText}
          text={text}
        />
        {costUsd > 0 && (
          <p className="text-muted-foreground text-xs">
            This chat has cost about ${costUsd.toFixed(2)} on your API key.
          </p>
        )}
      </div>
    </main>
  );
}
