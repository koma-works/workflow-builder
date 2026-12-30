"use client";

import { useAtomValue } from "jotai";
import { ArrowUp, SlidersHorizontal, SquarePen } from "lucide-react";
import { usePathname } from "next/navigation";
import {
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { AiError } from "@/components/ai-error";
import { AutonomyDial, type AutonomyLevel } from "@/components/autonomy-dial";
import {
  type SuggestedPrompt,
  SuggestedPrompts,
} from "@/components/suggested-prompts";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useAgentChat } from "@/hooks/use-agent-chat";
import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import { useStickToEnd } from "@/hooks/use-stick-to-end";
import { isWorking } from "@/lib/agent/agent-chat-store";
import { type Autonomy, parseFailure } from "@/lib/agent/agent-shared";
import { collectSources } from "@/lib/agent/cite";
import { nodesAtom } from "@/lib/workflow-store";
import { AgentAnswer } from "./agent-answer";

const PROMPTS: SuggestedPrompt[] = [
  { label: "Which runs failed this week, and why?", mode: "send" },
  { label: "Is anything waiting for my approval?", mode: "send" },
  { label: "Set up a new project", mode: "send" },
  {
    label: "Start a workflow for a ticket",
    prompt: "Start the [workflow name] workflow for ticket [ticket key]",
    mode: "fill",
  },
  {
    label: "Explain what a workflow does",
    prompt: "Explain step by step what the [workflow name] workflow does",
    mode: "fill",
  },
];

const CANVAS_PROMPTS: SuggestedPrompt[] = [
  { label: "Explain this workflow", mode: "send" },
  { label: "Check this workflow for problems", mode: "send" },
  {
    label: "Add a step",
    prompt: "After [step name], add a step that [what it should do]",
    mode: "fill",
  },
  {
    label: "Change a step",
    prompt: "Change [step name] so that it [what it should do]",
    mode: "fill",
  },
];

const EMPTY_CANVAS_PROMPTS: SuggestedPrompt[] = [
  {
    label: "Build a workflow",
    prompt: "Build a workflow that [what it should do]",
    mode: "fill",
  },
  {
    label: "Build one that runs every morning",
    prompt: "Build a workflow that every morning at 9 [what it should do]",
    mode: "fill",
  },
];

const CHANGES_SOMETHING = /^(Start|Set up) /;

/** For members, who can't start or change a workflow */
const READ_ONLY_PROMPTS = PROMPTS.filter(
  ({ label }) => !CHANGES_SOMETHING.test(label)
);
const READ_ONLY_CANVAS_PROMPTS = CANVAS_PROMPTS.filter(
  ({ mode }) => mode === "send"
);

const ALL_PROMPTS = [...PROMPTS, ...CANVAS_PROMPTS, ...EMPTY_CANVAS_PROMPTS];

/** The parts of the prompts above that are the person's own, in brackets */
const BLANKS = [
  ...new Set(
    ALL_PROMPTS.flatMap(({ prompt }) => prompt?.match(/\[[^\]]+\]/g) ?? [])
  ),
];

/** Selects the next blank, so that typing replaces it. False without one */
function selectBlank(input: HTMLTextAreaElement, from = 0): boolean {
  const next = BLANKS.map((blank) => ({
    start: input.value.indexOf(blank, from),
    length: blank.length,
  }))
    .filter(({ start }) => start !== -1)
    .sort((a, b) => a.start - b.start)[0];
  if (!next) {
    return false;
  }
  input.focus();
  input.setSelectionRange(next.start, next.start + next.length);
  return true;
}

const LEVELS: (AutonomyLevel & { value: Autonomy; short: string })[] = [
  {
    value: "look",
    label: "Only look things up",
    short: "Only looks things up",
    rule: "The agent reads your workflows, runs, projects and tickets. It can't start or change anything.",
  },
  {
    value: "ask",
    label: "Ask before it starts one",
    short: "Asks before it starts a workflow",
    rule: "You see each workflow with its input, and it starts when you say yes. Changes on the canvas are made at once, and you can undo them.",
  },
  {
    value: "alone",
    label: "Start them alone",
    short: "Starts workflows alone",
    rule: "Workflows start without asking you. Steps that are set to ask first still wait for you.",
  },
];

function Composer({
  text,
  onTextChange,
  onSend,
  isBusy,
  inputRef,
  placeholder,
}: {
  text: string;
  onTextChange: (text: string) => void;
  onSend: (text: string) => void;
  isBusy: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  placeholder: string;
}) {
  const hintId = useId();
  const canSend = text.trim() !== "" && !isBusy;
  const openBlanks = BLANKS.filter((blank) => text.includes(blank));
  const hasBlank = openBlanks.length > 0;

  const submit = (event: FormEvent | KeyboardEvent) => {
    event.preventDefault();
    if (inputRef.current && selectBlank(inputRef.current)) {
      return;
    }
    if (canSend) {
      onSend(text.trim());
    }
  };

  return (
    <form onSubmit={submit}>
      {hasBlank && (
        <p className="mb-2 text-muted-foreground text-xs" id={hintId}>
          Fill in the{" "}
          {openBlanks.map((blank) => blank.slice(1, -1)).join(" and the ")}{" "}
          before you send this.
        </p>
      )}
      <div className="relative">
        <Textarea
          aria-describedby={hasBlank ? hintId : undefined}
          aria-label="Message to the agent"
          className="max-h-48 min-h-14 resize-none bg-card py-4 pr-14"
          onChange={(event) => onTextChange(event.target.value)}
          onKeyDown={(event) => {
            // Enter also ends the writing of some characters, for example Japanese
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              submit(event);
            }
            if (
              event.key === "Tab" &&
              !event.shiftKey &&
              selectBlank(event.currentTarget, event.currentTarget.selectionEnd)
            ) {
              event.preventDefault();
            }
          }}
          placeholder={placeholder}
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
      </div>
    </form>
  );
}

function AutonomyPanel({
  autonomy,
  onChange,
}: {
  autonomy: Autonomy;
  onChange: (autonomy: Autonomy) => void;
}) {
  const current = LEVELS.find(({ value }) => value === autonomy);
  return (
    <Collapsible className="flex flex-col-reverse gap-2">
      <CollapsibleTrigger asChild>
        <Button
          className="w-fit text-muted-foreground"
          size="sm"
          variant="ghost"
        >
          <SlidersHorizontal />
          {current?.short}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <AutonomyDial
          levels={LEVELS}
          onChange={(value) => onChange(value as Autonomy)}
          value={autonomy}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

/** The chat with its header and message box, as high as what it is shown in */
export function AgentChatView({
  userId,
  text,
  onTextChange,
  inputRef,
}: {
  userId: string;
  /** The message being written. Kept outside, so it stays when this closes */
  text: string;
  onTextChange: (text: string) => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const { chat, messages, status, error, isStopped, autonomy } =
    useAgentChat(userId);
  const [announcement, announce] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useStickToEnd(scrollRef, endRef, messages, status);

  const sources = useMemo(() => collectSources(messages), [messages]);
  const isBusy = isWorking(status);
  const failure = error && status === "error" ? parseFailure(error) : null;
  const last = messages.at(-1);

  const isOnCanvas = usePathname().startsWith("/workflows/");
  const hasSteps = useAtomValue(nodesAtom).some(
    ({ data }) => data.type === "action"
  );
  const isReadOnlyMember = useIsReadOnlyMember();
  const getPrompts = () => {
    if (isReadOnlyMember) {
      return isOnCanvas ? READ_ONLY_CANVAS_PROMPTS : READ_ONLY_PROMPTS;
    }
    if (!isOnCanvas) {
      return PROMPTS;
    }
    return hasSteps ? CANVAS_PROMPTS : EMPTY_CANVAS_PROMPTS;
  };
  const getScope = () => {
    if (isReadOnlyMember) {
      return "It looks things up in your group's workflows, runs, projects and tickets.";
    }
    return isOnCanvas
      ? "It can build and change the workflow on this canvas. It also looks things up and starts workflows for you."
      : "It looks things up in your workflows, runs, projects and tickets, and can set up a project, or build or start a workflow for you.";
  };

  const fill = (prompt: string) => {
    onTextChange(prompt);
    // After the text is in the box
    requestAnimationFrame(() => {
      if (inputRef.current) {
        selectBlank(inputRef.current);
      }
    });
  };

  const send = (message: string) => {
    onTextChange("");
    chat.send(message);
    endRef.current?.scrollIntoView({ block: "end" });
  };

  return (
    <>
      {/* Always there, because a region that appears with its text isn't read */}
      <output className="sr-only">{announcement}</output>
      {/* Room at the end for the button that closes the sheet */}
      <SheetHeader className="h-12 shrink-0 flex-row items-center justify-between border-b pr-14">
        <SheetTitle className="display text-2xl text-primary">Agent</SheetTitle>
        {messages.length > 0 && (
          <Button
            onClick={() => {
              chat.reset();
              inputRef.current?.focus();
            }}
            size="sm"
            variant="outline"
          >
            <SquarePen />
            New chat
          </Button>
        )}
      </SheetHeader>

      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
        ref={scrollRef}
      >
        {messages.length === 0 && (
          <SuggestedPrompts
            inputRef={inputRef}
            onFill={fill}
            onSend={send}
            prompts={getPrompts()}
            scope={getScope()}
          />
        )}
        <ol className="space-y-8">
          {messages.map((message) => {
            const isLast = message === last;
            if (message.role === "user") {
              return (
                <li className="flex justify-end" key={message.id}>
                  <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-muted px-4 py-2.5 text-sm">
                    <span className="sr-only">You: </span>
                    {message.parts.map((part) =>
                      part.type === "text" ? part.text : ""
                    )}
                  </p>
                </li>
              );
            }
            return (
              <li key={message.id}>
                <AgentAnswer
                  announce={announce}
                  chat={chat}
                  hasFailed={isLast && failure !== null}
                  isLast={isLast}
                  isLive={isLast && isBusy}
                  isStopped={isLast && isStopped}
                  message={message}
                  onAsk={send}
                  sources={sources}
                />
              </li>
            );
          })}
          {/* Nothing of the answer is there yet */}
          {last?.role === "user" && !failure && (
            <li>
              <AgentAnswer
                announce={announce}
                chat={chat}
                hasFailed={false}
                isLast
                isLive={isBusy}
                isStopped={isStopped}
                message={{ id: "next", role: "assistant", parts: [] }}
                onAsk={send}
                sources={sources}
              />
            </li>
          )}
        </ol>
        {failure && (
          <AiError
            className="mt-6"
            code={failure.code}
            kept={messages.length > 1 ? "This chat is kept." : undefined}
            kind={failure.kind}
            primary={
              failure.isSignedOut
                ? {
                    label: "Sign in",
                    onClick: () => window.location.reload(),
                  }
                : { label: "Try again", onClick: () => chat.resume() }
            }
            reason={failure.reason}
            secondary={{ label: "New chat", onClick: () => chat.reset() }}
            title={failure.title}
          />
        )}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Composer
          inputRef={inputRef}
          isBusy={isBusy}
          onSend={send}
          onTextChange={onTextChange}
          placeholder={
            isOnCanvas && !isReadOnlyMember
              ? "Say what to build or change, or ask"
              : "Ask about your workflows, runs and tickets"
          }
          text={text}
        />
        {!isReadOnlyMember && (
          <div className="mt-1">
            <AutonomyPanel autonomy={autonomy} onChange={chat.setAutonomy} />
          </div>
        )}
      </div>
    </>
  );
}
