"use client";

import * as React from "react";

/*
  Streaming response - AX Patterns (https://axpatterns.design/patterns/streaming)
  Show the answer as it is written, so waiting feels like reading.

  - Stop is there for the whole time the answer is written. Esc stops too.
  - Stopping keeps every word already written, and says so.
  - The streaming text is never a live region. A hidden status announces
    only: generating, complete, stopped, failed.
  - After a few seconds of silence, 1 honest line says it is still working.
  - Under reduced motion the caret does not blink.

  You own the stream: pass the text so far and the status.
*/

export type StreamStatus = "waiting" | "streaming" | "done" | "stopped" | "error";

export type StreamingResponseProps = {
  /* the answer so far */
  text: string;
  status: StreamStatus;
  onStop: () => void;
  onContinue?: () => void;
  onRetry?: () => void;
  /* 1 line on what broke */
  errorMessage?: string;
  /* show "Still working" after this long with no first word */
  slowAfterMs?: number;
  /* shown when done: copy, retry, feedback */
  actions?: React.ReactNode;
  className?: string;
};

const said: Record<StreamStatus, string> = {
  waiting: "Generating a response",
  streaming: "Generating a response",
  done: "Response complete",
  stopped: "Response stopped",
  error: "Response failed",
};

const quiet =
  "inline-flex min-h-11 items-center rounded-md border bg-background px-4 text-sm font-medium outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring";

export function StreamingResponse({
  text,
  status,
  onStop,
  onContinue,
  onRetry,
  errorMessage = "Connection lost.",
  slowAfterMs = 4000,
  actions,
  className,
}: StreamingResponseProps) {
  const live = status === "waiting" || status === "streaming";
  const [slow, setSlow] = React.useState(false);

  React.useEffect(() => {
    if (status !== "waiting") return;
    const t = window.setTimeout(() => setSlow(true), slowAfterMs);
    return () => {
      window.clearTimeout(t);
      setSlow(false);
    };
  }, [status, slowAfterMs]);

  React.useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onStop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [live, onStop]);

  return (
    <div className={["text-sm text-foreground", className].filter(Boolean).join(" ")}>
      <div aria-live="off" className="leading-7 max-w-prose whitespace-pre-wrap">
        {status === "waiting" ? (
          <span aria-hidden="true" className="inline-flex gap-1 py-2">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="bg-muted-foreground/60 size-2 rounded-full motion-safe:animate-pulse"
                style={{ animationDelay: `${i * 200}ms` }}
              />
            ))}
          </span>
        ) : (
          <>
            {text}
            {status === "streaming" && (
              <span
                aria-hidden="true"
                className="ml-0.5 w-0.5 translate-y-0.5 bg-foreground inline-block h-4 motion-safe:animate-pulse"
              />
            )}
          </>
        )}
      </div>

      {status === "waiting" && slow && (
        <p className="text-muted-foreground mt-1">Still working - long answers take a moment.</p>
      )}

      {live && (
        <button type="button" onClick={onStop} className={`${quiet} mt-3 gap-2`}>
          <span aria-hidden="true" className="size-3 rounded-[2px] bg-current" />
          Stop
        </button>
      )}

      {status === "stopped" && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-muted-foreground">
            You stopped this answer. What was written is kept.
          </p>
          {onContinue && (
            <button type="button" onClick={onContinue} className={quiet}>
              Continue
            </button>
          )}
        </div>
      )}

      {status === "error" && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-muted-foreground">
            {errorMessage} {text ? "What was written is kept." : ""}
          </p>
          {onRetry && (
            <button type="button" onClick={onRetry} className={quiet}>
              Retry
            </button>
          )}
        </div>
      )}

      {status === "done" && actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}

      <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {said[status]}
      </span>
    </div>
  );
}
