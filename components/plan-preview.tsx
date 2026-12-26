"use client";

import * as React from "react";

/*
  Intent preview and plan - AX Patterns (https://axpatterns.design/patterns/intent-preview)
  Show the plan before the agent starts, so people can fix it early.

  - The goal said back with the details filled in, numbered steps in plain words
    and real numbers, and what the agent will use. Nothing has started.
  - Fix 1 step in place; it is marked "Edited by you".
  - "Start · 4 steps" names the size of the job, beside "I'll do it myself".
  - Once started, the same list becomes the progress list: done, now, next -
    in icons and words, not colour alone.
  - "Plan ready for review" is announced politely; focus does not move.
*/

export type PlanStep = { id: string; text: string };

export type PlanPreviewProps = {
  /* the task said back: "Plan the Year 5 trip to the Science Museum on 14 March for 32 pupils" */
  goal: string;
  steps: PlanStep[];
  /* what the agent will touch: "School card", "Parent emails" */
  uses?: string[];
  /* review: nothing has started. running: follows the plan. done: every step ticked.
     stopped: the job ended before the last step. */
  status: "review" | "running" | "done" | "stopped";
  /* while running or stopped, the index of the first step that isn't done */
  current?: number;
  /* gets the steps as the person left them */
  onStart: (steps: PlanStep[]) => void;
  onDoItMyself?: () => void;
  /* 1 past-tense line for the end: "Booked the coach and 32 tickets, and emailed 32 parents." */
  doneSummary?: string;
  className?: string;
};

const button =
  "inline-flex min-h-11 items-center justify-center rounded-md px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const small =
  "inline-flex min-h-6 items-center rounded-md px-2 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

export function PlanPreview({
  goal,
  steps: initial,
  uses,
  status,
  current = 0,
  onStart,
  onDoItMyself,
  doneSummary,
  className,
}: PlanPreviewProps) {
  const uid = React.useId();
  const [steps, setSteps] = React.useState(initial);
  const [edited, setEdited] = React.useState<string[]>([]);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const editButtons = React.useRef(new Map<string, HTMLButtonElement>());

  function open(step: PlanStep) {
    setEditing(step.id);
    setDraft(step.text);
  }
  function close(id: string, save: boolean) {
    const text = draft.trim();
    if (save && text) {
      setSteps((all) => all.map((s) => (s.id === id ? { ...s, text } : s)));
      if (text !== steps.find((s) => s.id === id)?.text)
        setEdited((e) => (e.includes(id) ? e : [...e, id]));
    }
    setEditing(null);
    window.requestAnimationFrame(() => editButtons.current.get(id)?.focus());
  }

  const total = steps.length;
  const said =
    status === "review"
      ? "Plan ready for review"
      : status === "running"
        ? `Working, step ${Math.min(current + 1, total)} of ${total}`
        : status === "stopped"
          ? `Stopped, ${current} of ${total} done`
          : "Done";

  return (
    <section
      aria-labelledby={`${uid}-goal`}
      className={["bg-card text-sm text-card-foreground rounded-lg border p-4", className]
        .filter(Boolean)
        .join(" ")}
    >
      <p className="text-xs text-muted-foreground font-medium tracking-wide uppercase">
        {status === "review"
          ? "Plan · nothing has started"
          : status === "running"
            ? `Working · step ${Math.min(current + 1, total)} of ${total}`
            : status === "stopped"
              ? `Stopped · ${current} of ${total} done`
              : "Done"}
      </p>
      <h3 id={`${uid}-goal`} className="text-base mt-1 font-semibold">
        {goal}
      </h3>

      <ol className="mt-3 space-y-1">
        {steps.map((step, i) => {
          const state =
            status === "review"
              ? "plan"
              : status === "done" || i < current
                ? "done"
                : i === current && status === "running"
                  ? "now"
                  : "next";
          const isEditing = editing === step.id;
          return (
            <li key={step.id} className="py-1.5 flex items-start gap-3 rounded-md px-1">
              <span
                aria-hidden="true"
                className={[
                  "mt-0.5 size-5 text-xs flex shrink-0 items-center justify-center rounded-full border tabular-nums",
                  state === "done" ? "border-primary bg-primary text-primary-foreground" : "",
                  state === "now" ? "border-primary text-foreground" : "",
                  state === "next" ? "text-muted-foreground" : "",
                ].join(" ")}
              >
                {state === "done" ? "✓" : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      close(step.id, true);
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <label htmlFor={`${uid}-${step.id}`} className="sr-only">
                      Step {i + 1}
                    </label>
                    <input
                      id={`${uid}-${step.id}`}
                      autoFocus
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          // Only this field, not what it is shown in
                          e.stopPropagation();
                          close(step.id, false);
                        }
                      }}
                      className="min-h-9 bg-background focus-visible:ring-ring min-w-0 flex-1 rounded-md border px-2 outline-none focus-visible:ring-2"
                    />
                    <button type="submit" className={small}>
                      Save
                    </button>
                    <button type="button" onClick={() => close(step.id, false)} className={small}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <span
                    className={
                      state === "next"
                        ? "text-muted-foreground"
                        : state === "now"
                          ? "font-medium"
                          : ""
                    }
                  >
                    {step.text}
                    {state !== "plan" && (
                      <span className="sr-only">
                        {state === "done"
                          ? " - done"
                          : state === "now"
                            ? " - in progress"
                            : " - next"}
                      </span>
                    )}
                  </span>
                )}
                {edited.includes(step.id) && !isEditing && (
                  <span className="text-xs text-muted-foreground ml-2">Edited by you</span>
                )}
              </div>
              {status === "review" && !isEditing && (
                <button
                  type="button"
                  ref={(el) => {
                    if (el) editButtons.current.set(step.id, el);
                    else editButtons.current.delete(step.id);
                  }}
                  onClick={() => open(step)}
                  aria-label={`Edit step ${i + 1}, ${step.text}`}
                  className={small}
                >
                  Edit
                </button>
              )}
              {state === "now" && (
                <span className="text-xs text-muted-foreground" aria-hidden="true">
                  Now
                </span>
              )}
            </li>
          );
        })}
      </ol>

      {uses && uses.length > 0 && (
        <p className="text-muted-foreground mt-3">
          <span className="text-foreground font-medium">Uses: </span>
          {uses.join(", ")}
        </p>
      )}

      {status === "review" && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onStart(steps)}
            disabled={editing !== null}
            className={`${button} bg-primary text-primary-foreground hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50`}
          >
            Start · {total} {total === 1 ? "step" : "steps"}
          </button>
          {onDoItMyself && (
            <button
              type="button"
              onClick={onDoItMyself}
              className={`${button} hover:bg-accent hover:text-accent-foreground`}
            >
              I&apos;ll do it myself
            </button>
          )}
        </div>
      )}

      {status === "done" && doneSummary && (
        <p className="text-muted-foreground mt-3">{doneSummary}</p>
      )}

      <span role="status" aria-live="polite" className="sr-only">
        {said}
      </span>
    </section>
  );
}
