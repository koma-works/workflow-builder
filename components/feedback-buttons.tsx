"use client";

import * as React from "react";

/*
  Granular feedback - AX Patterns (https://axpatterns.design/patterns/granular-feedback)
  Let people say what was wrong, not only thumbs up or down.

  - 2 thumbs under the answer, named "Good answer" and "Bad answer", with aria-pressed.
  - A tap opens a small form below the answer, not over it: 4 or 5 reasons as
    chips (1 tap picks), an optional note, and "Send this chat with my
    feedback" - off until ticked.
  - Send works with a reason alone; the note is never required.
  - Focus moves into the form and back to the thumb. Escape closes.
  - "Feedback sent" is read out politely, and 1 line says what was sent.
*/

export type Rating = "good" | "bad";

export type FeedbackPayload = {
  rating: Rating;
  reasons: string[];
  note: string;
  /* true only when the person ticked the box */
  shareChat: boolean;
};

export type FeedbackButtonsProps = {
  onSubmit: (feedback: FeedbackPayload) => void | Promise<void>;
  /* reasons by what people saw - not "Hallucination" */
  badReasons?: string[];
  goodReasons?: string[];
  /* hide "Send this chat with my feedback" when nothing else is ever sent */
  allowShareChat?: boolean;
  className?: string;
};

const DEFAULT_BAD = ["Not what I asked", "Wrong or made up", "Out of date", "Too long", "Unsafe"];
const DEFAULT_GOOD = ["Correct", "Easy to follow", "Saved me time", "Good sources"];

function Thumb({ down, filled }: { down?: boolean; filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`size-4 ${down ? "rotate-180" : ""}`}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 10v11M15 5.9 14 10h5.8a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 18.4 21H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3l4-8a3 3 0 0 1 4 3.9z" />
    </svg>
  );
}

const icon =
  "inline-flex size-9 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-foreground";

export function FeedbackButtons({
  onSubmit,
  badReasons = DEFAULT_BAD,
  goodReasons = DEFAULT_GOOD,
  allowShareChat = true,
  className,
}: FeedbackButtonsProps) {
  const uid = React.useId();
  const [rating, setRating] = React.useState<Rating | null>(null);
  const [open, setOpen] = React.useState(false);
  const [reasons, setReasons] = React.useState<string[]>([]);
  const [note, setNote] = React.useState("");
  const [share, setShare] = React.useState(false);
  const [sent, setSent] = React.useState<string | null>(null);
  const [said, setSaid] = React.useState("");
  const goodThumb = React.useRef<HTMLButtonElement>(null);
  const badThumb = React.useRef<HTMLButtonElement>(null);
  const thumbFor = (r: Rating) => (r === "good" ? goodThumb : badThumb);
  const form = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (open) form.current?.querySelector<HTMLElement>("button, textarea, input")?.focus();
  }, [open, rating]);

  function rate(r: Rating) {
    setRating(r);
    setReasons([]);
    setNote("");
    setShare(false);
    setSent(null);
    setOpen(true);
    setSaid("Feedback form opened");
  }

  function close() {
    setOpen(false);
    setSaid("Feedback form closed");
    const r = rating;
    window.requestAnimationFrame(() => r && thumbFor(r).current?.focus());
  }

  async function send() {
    if (!rating) return;
    await onSubmit({ rating, reasons, note: note.trim(), shareChat: share });
    const what = [reasons.join(", "), note.trim() && "your note", share && "this chat"]
      .filter(Boolean)
      .join(" and ");
    setSent(`Thanks - we got your feedback${what ? `: ${what}` : ""}.`);
    setOpen(false);
    setSaid("Feedback sent");
    const r = rating;
    window.requestAnimationFrame(() => thumbFor(r).current?.focus());
  }

  const list = rating === "good" ? goodReasons : badReasons;
  const canSend = reasons.length > 0 || note.trim().length > 0;

  return (
    <div className={["text-sm", className].filter(Boolean).join(" ")}>
      <div className="flex items-center gap-1">
        <button
          ref={goodThumb}
          type="button"
          aria-pressed={rating === "good"}
          aria-expanded={open && rating === "good"}
          aria-controls={`${uid}-form`}
          aria-label="Good answer"
          onClick={() => (open && rating === "good" ? close() : rate("good"))}
          className={icon}
        >
          <Thumb filled={rating === "good"} />
        </button>
        <button
          ref={badThumb}
          type="button"
          aria-pressed={rating === "bad"}
          aria-expanded={open && rating === "bad"}
          aria-controls={`${uid}-form`}
          aria-label="Bad answer"
          onClick={() => (open && rating === "bad" ? close() : rate("bad"))}
          className={icon}
        >
          <Thumb down filled={rating === "bad"} />
        </button>
        {sent && !open && <p className="text-muted-foreground ml-2">{sent}</p>}
      </div>

      <div
        id={`${uid}-form`}
        ref={form}
        hidden={!open}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            // Only this form, not what it is shown in
            e.stopPropagation();
            close();
          }
        }}
        className="bg-card text-card-foreground mt-2 rounded-lg border p-4"
      >
        <p id={`${uid}-q`} className="font-medium">
          {rating === "good" ? "What was good?" : "What was wrong?"}
        </p>
        <div role="group" aria-labelledby={`${uid}-q`} className="mt-2 flex flex-wrap gap-2">
          {list.map((r) => {
            const on = reasons.includes(r);
            return (
              <button
                key={r}
                type="button"
                aria-pressed={on}
                onClick={() => setReasons((all) => (on ? all.filter((x) => x !== r) : [...all, r]))}
                className={[
                  "min-h-9 focus-visible:ring-ring inline-flex items-center gap-1 rounded-full border px-3 transition-colors outline-none focus-visible:ring-2",
                  on
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background hover:bg-accent hover:text-accent-foreground",
                ].join(" ")}
              >
                {on && <span aria-hidden="true">✓</span>}
                {r}
              </button>
            );
          })}
        </div>
        <label htmlFor={`${uid}-note`} className="text-muted-foreground mt-3 block">
          Anything else? (optional)
        </label>
        <textarea
          id={`${uid}-note`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          className="bg-background focus-visible:ring-ring mt-1 w-full rounded-md border p-2 outline-none focus-visible:ring-2"
        />
        {allowShareChat && (
          <label className="mt-2 flex min-h-6 cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={share}
              onChange={(e) => setShare(e.target.checked)}
              className="accent-primary size-4"
            />
            Send this chat with my feedback
          </label>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={send}
            disabled={!canSend}
            className="min-h-11 bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-ring focus-visible:ring-offset-background inline-flex items-center justify-center rounded-md px-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
          >
            Send
          </button>
          <button
            type="button"
            onClick={close}
            className="min-h-11 hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring inline-flex items-center justify-center rounded-md px-4 font-medium outline-none focus-visible:ring-2"
          >
            Cancel
          </button>
        </div>
      </div>

      <span role="status" aria-live="polite" className="sr-only">
        {said}
      </span>
    </div>
  );
}
