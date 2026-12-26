"use client";

/*
  Error, refusal and limits - AX Patterns (https://axpatterns.design/patterns/errors-and-refusals)
  Say no clearly, say why, and offer a way on.

  - 1 line on what happened, 1 on why, what still works, and 1 main way on.
  - The way on is a real action, not a link to help.
  - Never an error code as the main message; it goes in a details row.
  - The title is announced once, politely. Focus does not move to the error.
  - The icon and the words carry the meaning, not the colour alone.
*/

export type AiErrorProps = {
  /* what happened, in plain words: "The answer stopped part-way" */
  title: string;
  /* why, in 1 line; for a limit, when it resets */
  reason: string;
  /* what still works: "What was written is kept." */
  kept?: string;
  /* the 1 main way on */
  primary: { label: string; onClick: () => void };
  /* a quieter option: copy what is here, report, remind me */
  secondary?: { label: string; onClick: () => void };
  /* for support only; shown in a closed details row */
  code?: string;
  /* error: something broke. refusal: the AI will not. limit: a quota was reached. */
  kind?: "error" | "refusal" | "limit";
  className?: string;
};

const paths: Record<NonNullable<AiErrorProps["kind"]>, string> = {
  error:
    "M12 8v5M12 16.5v.5M10.3 3.9L2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  refusal: "M5.6 5.6l12.8 12.8M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  limit: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
};

const button =
  "inline-flex min-h-11 items-center justify-center rounded-md px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function AiError({
  title,
  reason,
  kept,
  primary,
  secondary,
  code,
  kind = "error",
  className,
}: AiErrorProps) {
  return (
    <div
      className={["bg-card text-sm text-card-foreground rounded-lg border p-4", className]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="flex gap-3">
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className={`mt-0.5 size-5 shrink-0 ${kind === "error" ? "text-destructive" : "text-muted-foreground"}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={paths[kind]} />
        </svg>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{title}</p>
          <p className="text-muted-foreground mt-1">{reason}</p>
          {kept && <p className="text-muted-foreground mt-1">{kept}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={primary.onClick}
              className={`${button} bg-primary text-primary-foreground hover:bg-primary/90`}
            >
              {primary.label}
            </button>
            {secondary && (
              <button
                type="button"
                onClick={secondary.onClick}
                className={`${button} hover:bg-accent hover:text-accent-foreground`}
              >
                {secondary.label}
              </button>
            )}
          </div>
          {code && (
            <details className="text-xs text-muted-foreground mt-3">
              <summary className="cursor-pointer">Details for support</summary>
              <code className="mt-1 block">{code}</code>
            </details>
          )}
        </div>
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {title}
      </span>
    </div>
  );
}
