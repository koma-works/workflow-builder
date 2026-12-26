"use client";

import * as React from "react";

/*
  Autonomy dial - AX Patterns (https://axpatterns.design/patterns/autonomy-dial)
  Let people set how much the agent may do alone, from ask-every-time to just-do-it.

  - 2 to 4 levels, named by what happens - never Low / Medium / High.
  - The rule under the dial names the real line: "Refunds over £200 wait for you."
  - A radio group with a visible label, not a slider with no steps.
  - JobStatus tags each job "Done alone", "Approved by you" or "Waiting for you"
    in words, so people can check the setting is right.
*/

export type AutonomyLevel = {
  value: string;
  /* what happens: "Ask for big ones" */
  label: string;
  /* the rule with the real line: "Refunds over £200 wait for you." */
  rule: string;
};

export type AutonomyDialProps = {
  levels: AutonomyLevel[];
  value: string;
  onChange: (value: string) => void;
  /* the question the dial answers */
  label?: string;
  /* 1 line saying the level can change */
  note?: string;
  className?: string;
};

export function AutonomyDial({
  levels,
  value,
  onChange,
  label = "How much can the agent do alone?",
  note = "You can change this any time.",
  className,
}: AutonomyDialProps) {
  const uid = React.useId();
  const current = levels.find((l) => l.value === value);

  return (
    <fieldset
      aria-describedby={`${uid}-rule`}
      className={["bg-card text-sm text-card-foreground min-w-0 rounded-lg border p-4", className]
        .filter(Boolean)
        .join(" ")}
    >
      <legend className="text-base float-left mb-3 w-full font-semibold">{label}</legend>
      <div
        className="clear-both grid gap-2"
        style={{ gridTemplateColumns: `repeat(${levels.length}, minmax(0, 1fr))` }}
      >
        {levels.map((level) => {
          const on = level.value === value;
          return (
            <label
              key={level.value}
              className={[
                "min-h-11 relative flex cursor-pointer items-center justify-center rounded-md border px-3 py-2 text-center font-medium transition-colors",
                "has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-background has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-2",
                on
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-accent hover:text-accent-foreground",
              ].join(" ")}
            >
              <input
                type="radio"
                name={`${uid}-level`}
                value={level.value}
                checked={on}
                onChange={() => onChange(level.value)}
                className="sr-only"
              />
              {level.label}
            </label>
          );
        })}
      </div>
      <p id={`${uid}-rule`} className="mt-3">
        {current?.rule}
      </p>
      {note && <p className="text-muted-foreground mt-1">{note}</p>}
    </fieldset>
  );
}

export type JobStatusKind = "alone" | "approved" | "waiting";

const jobStatus: Record<JobStatusKind, { text: string; className: string }> = {
  alone: { text: "Done alone", className: "border-border text-muted-foreground" },
  approved: { text: "Approved by you", className: "border-border text-foreground" },
  waiting: {
    text: "Waiting for you",
    className: "border-amber-500/50 text-amber-700 dark:text-amber-400",
  },
};

/* the tag on each job: words, never only a colour dot */
export function JobStatus({ status, className }: { status: JobStatusKind; className?: string }) {
  const s = jobStatus[status];
  return (
    <span
      className={[
        "gap-1.5 py-0.5 text-xs inline-flex items-center rounded-full border px-2 font-medium",
        s.className,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span aria-hidden="true">{status === "waiting" ? "●" : "✓"}</span>
      {s.text}
    </span>
  );
}
