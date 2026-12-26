"use client";

import * as React from "react";

/*
  Suggested prompts - AX Patterns (https://axpatterns.design/patterns/suggested-prompts)
  Offer 3 or 4 example asks, so people know what to type and what the AI can do.

  - Each example is a whole, specific ask - not a category.
  - A pencil means it fills the box to edit; an arrow means it sends at once.
    Use "fill" when the ask has parts that are the person's own: "[Kyoto]".
  - Each suggestion is a real button, named with the whole ask and what a tap does.
  - After filling the box, focus moves into it.
*/

export type SuggestedPrompt = {
  /* about 6 words, sentence case */
  label: string;
  /* the whole ask; defaults to the label */
  prompt?: string;
  /* fill the box to edit, or send at once */
  mode: "fill" | "send";
};

export type SuggestedPromptsProps = {
  /* 1 line on what the AI can do, so the examples make sense */
  scope: string;
  greeting?: string;
  prompts: SuggestedPrompt[];
  onFill: (prompt: string) => void;
  onSend: (prompt: string) => void;
  /* the message box: it gets focus after a fill */
  inputRef?: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  /* shows "More ideas" */
  onShuffle?: () => void;
  className?: string;
};

function Icon({ mode }: { mode: "fill" | "send" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="text-muted-foreground size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {mode === "fill" ? (
        <path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4" />
      ) : (
        <path d="M5 12h14M13 6l6 6-6 6" />
      )}
    </svg>
  );
}

export function SuggestedPrompts({
  scope,
  greeting,
  prompts,
  onFill,
  onSend,
  inputRef,
  onShuffle,
  className,
}: SuggestedPromptsProps) {
  const [said, setSaid] = React.useState("");

  function pick(p: SuggestedPrompt) {
    const ask = p.prompt ?? p.label;
    if (p.mode === "send") {
      onSend(ask);
      setSaid("Message sent");
      return;
    }
    onFill(ask);
    setSaid("Prompt added to the message box");
    /* after the parent has put the text in the box */
    window.requestAnimationFrame(() => inputRef?.current?.focus());
  }

  return (
    <div className={["text-sm", className].filter(Boolean).join(" ")}>
      {greeting && <p className="text-lg text-foreground font-semibold">{greeting}</p>}
      <p className="text-muted-foreground mt-1">{scope}</p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {prompts.map((p) => {
          const ask = p.prompt ?? p.label;
          return (
            <li key={p.label}>
              <button
                type="button"
                onClick={() => pick(p)}
                aria-label={`${p.mode === "fill" ? "Fill the message box with" : "Send"}: ${ask}`}
                className="min-h-11 bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-2"
              >
                <span>{p.label}</span>
                <Icon mode={p.mode} />
              </button>
            </li>
          );
        })}
      </ul>
      {onShuffle && (
        <button
          type="button"
          onClick={onShuffle}
          className="text-xs text-muted-foreground hover:text-foreground focus-visible:ring-ring mt-3 inline-flex min-h-6 items-center rounded-md underline-offset-4 outline-none hover:underline focus-visible:ring-2"
        >
          More ideas
        </button>
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {said}
      </span>
    </div>
  );
}
