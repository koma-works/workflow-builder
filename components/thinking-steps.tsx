"use client";

import * as React from "react";

/*
  Thinking and processing steps - AX Patterns (https://axpatterns.design/patterns/thinking-steps)
  Make 1 to 60 seconds of silence feel like progress, with steps people can open.

  - Done steps get a tick, the current 1 pulses, the next ones are faint.
  - A timer proves time is passing. Screen readers do not read it.
  - When the answer starts, the steps fold to 1 line: "Thought for 8 s · 5 steps".
  - Only the start ("Thinking") and the end ("Response complete") are announced.
*/

export type ThinkingStep = {
  /* a verb and the real thing: "Reading the 3 files you attached" */
  label: string;
  /* what the step found - files, dates, sources */
  detail?: React.ReactNode;
};

export type ThinkingStepsProps = {
  steps: ThinkingStep[];
  /* index of the step running now; steps.length (or more) means finished */
  current: number;
  /* fold to 1 line; set it when the first word of the answer arrives */
  folded?: boolean;
  className?: string;
};

export function ThinkingSteps({ steps, current, folded, className }: ThinkingStepsProps) {
  const uid = React.useId();
  const finished = current >= steps.length;
  const [seconds, setSeconds] = React.useState(0);
  const [open, setOpen] = React.useState(false);
  const [detail, setDetail] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (finished) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [finished]);

  const isFolded = (folded ?? finished) && !open;
  const count = `${steps.length} ${steps.length === 1 ? "step" : "steps"}`;
  // No time is known for an answer that was already there
  const summary = finished
    ? seconds > 0
      ? `Thought for ${seconds} s · ${count}`
      : count
    : (steps[current]?.label ?? "Thinking");

  return (
    <div className={["text-sm", className].filter(Boolean).join(" ")}>
      <button
        type="button"
        aria-expanded={!isFolded}
        aria-controls={`${uid}-steps`}
        onClick={() => setOpen((o) => !o)}
        className="min-h-11 text-muted-foreground hover:text-foreground focus-visible:ring-ring flex w-full items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={`size-4 shrink-0 transition-transform ${isFolded ? "" : "rotate-90"}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span className="flex-1 truncate">
          {isFolded ? summary : finished ? summary : "Thinking"}
        </span>
        {!finished && (
          <span aria-hidden="true" className="tabular-nums">
            {seconds} s
          </span>
        )}
      </button>

      <ol id={`${uid}-steps`} hidden={isFolded} className="mt-1 space-y-1 border-l pl-4">
        {steps.map((step, i) => {
          const state = i < current ? "done" : i === current ? "now" : "next";
          const shown = detail === i;
          return (
            <li key={i}>
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="flex size-4 shrink-0 items-center justify-center"
                >
                  {state === "done" ? (
                    <svg
                      viewBox="0 0 24 24"
                      className="text-primary size-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M5 12l5 5 9-10" />
                    </svg>
                  ) : (
                    <span
                      className={
                        state === "now"
                          ? "bg-primary size-2 rounded-full motion-safe:animate-pulse"
                          : "bg-muted-foreground/40 size-2 rounded-full"
                      }
                    />
                  )}
                </span>
                <span
                  className={
                    state === "next"
                      ? "text-muted-foreground/60 flex-1"
                      : state === "now"
                        ? "text-foreground flex-1 font-medium"
                        : "text-muted-foreground flex-1"
                  }
                >
                  {step.label}
                  <span className="sr-only">
                    {state === "done"
                      ? " - done"
                      : state === "now"
                        ? " - in progress"
                        : " - not started"}
                  </span>
                </span>
                {state === "done" && step.detail && (
                  <button
                    type="button"
                    aria-expanded={shown}
                    onClick={() => setDetail(shown ? null : i)}
                    className="text-xs text-muted-foreground hover:text-foreground focus-visible:ring-ring min-h-6 rounded-md px-2 outline-none focus-visible:ring-2"
                  >
                    {shown ? "Hide" : "Show"}
                  </button>
                )}
              </div>
              {shown && step.detail && (
                <div className="bg-muted/50 text-xs text-muted-foreground mt-1 ml-6 rounded-md p-2">
                  {step.detail}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <span role="status" aria-live="polite" className="sr-only">
        {finished ? "Response complete" : "Thinking"}
      </span>
    </div>
  );
}
