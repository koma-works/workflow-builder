"use client";

import * as React from "react";

/*
  Citations and sources - AX Patterns (https://axpatterns.design/patterns/citations)
  Link every claim in an AI answer to the source it came from.

  - 1 numbered marker per claim, at the end of the sentence it supports.
  - Each marker is a real button, at least 24 px, named with its source.
  - Opening a source shows title, site, date and the exact passage - on
    click, never only on hover - and highlights the claim.
  - A sentence with no source is flagged, not hidden.
*/

export type CitationSource = {
  title: string;
  site: string;
  /* shown beside the title: "12 Mar 2026" */
  date: string;
  url: string;
  /* the exact passage the claim came from */
  quote?: string;
};

export type CitationSegment = {
  text: string;
  /* 1-based number of the source that backs this sentence */
  source?: number;
  /* the AI could not ground this sentence */
  ungrounded?: boolean;
};

export type CitationsProps = {
  segments: CitationSegment[];
  sources: CitationSource[];
  className?: string;
};

export function Citations({ segments, sources, className }: CitationsProps) {
  const uid = React.useId();
  const [open, setOpen] = React.useState<number | null>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const markers = React.useRef(new Map<string, HTMLButtonElement>());
  const opener = React.useRef<string | null>(null);
  const current = open ? sources[open - 1] : null;

  React.useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);

  function close() {
    const back = opener.current;
    setOpen(null);
    if (back) markers.current.get(back)?.focus();
  }

  return (
    <div className={["text-sm text-foreground", className].filter(Boolean).join(" ")}>
      <p className="leading-7">
        {segments.map((seg, i) => {
          const src = seg.source ? sources[seg.source - 1] : undefined;
          const key = `${i}`;
          return (
            <span key={key}>
              <span
                className={[
                  open && seg.source === open ? "bg-primary/15 rounded-sm" : "",
                  seg.ungrounded ? "underline decoration-dotted underline-offset-4" : "",
                ].join(" ")}
              >
                {seg.text}
              </span>
              {src && (
                <button
                  type="button"
                  ref={(el) => {
                    if (el) markers.current.set(key, el);
                    else markers.current.delete(key);
                  }}
                  aria-label={`Source ${seg.source}: ${src.site}`}
                  aria-expanded={open === seg.source}
                  aria-controls={`${uid}-panel`}
                  onClick={() => {
                    opener.current = key;
                    setOpen(open === seg.source ? null : seg.source!);
                  }}
                  className="bg-muted text-xs hover:bg-primary hover:text-primary-foreground focus-visible:ring-ring aria-expanded:bg-primary aria-expanded:text-primary-foreground mx-1 inline-flex size-6 items-center justify-center rounded-full border align-middle font-medium outline-none focus-visible:ring-2"
                >
                  {seg.source}
                </button>
              )}
              {seg.ungrounded && (
                <span className="text-xs text-muted-foreground mx-1 rounded-sm border border-dashed px-1">
                  No source
                </span>
              )}{" "}
            </span>
          );
        })}
      </p>

      <div
        id={`${uid}-panel`}
        ref={panel}
        role="region"
        aria-label={current ? `Source ${open} of ${sources.length}, ${current.site}` : "Source"}
        tabIndex={-1}
        hidden={!current}
        className="bg-card text-card-foreground focus-visible:ring-ring mt-3 rounded-lg border p-4 outline-none focus-visible:ring-2"
      >
        {current && (
          <>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-medium">{current.title}</p>
                <p className="text-xs text-muted-foreground">
                  {current.site} · {current.date}
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                className="text-xs text-muted-foreground hover:text-foreground focus-visible:ring-ring min-h-6 rounded-md px-2 outline-none focus-visible:ring-2"
              >
                Close
              </button>
            </div>
            {current.quote && (
              <blockquote className="border-primary text-muted-foreground mt-3 border-l-2 pl-3">
                {current.quote}
              </blockquote>
            )}
            <a
              href={current.url}
              target="_blank"
              rel="noreferrer"
              className="text-xs mt-3 inline-flex min-h-6 items-center font-medium underline underline-offset-4"
            >
              Open the source
            </a>
          </>
        )}
      </div>

      <section aria-labelledby={`${uid}-h`} className="mt-4">
        <h4
          id={`${uid}-h`}
          className="text-xs text-muted-foreground font-medium tracking-wide uppercase"
        >
          Sources
        </h4>
        {sources.length === 0 ? (
          <p className="text-muted-foreground mt-2">
            No sources found - check this before you use it.
          </p>
        ) : (
          <ol className="mt-2 space-y-1">
            {sources.map((s, i) => (
              <li key={s.url} className="flex gap-2">
                <span className="text-muted-foreground w-4 shrink-0 tabular-nums">{i + 1}</span>
                <span>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="underline-offset-4 hover:underline"
                  >
                    {s.title}
                  </a>
                  <span className="text-muted-foreground">
                    {" "}
                    · {s.site} · {s.date}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <span role="status" aria-live="polite" className="sr-only">
        {`Response complete, ${sources.length} ${sources.length === 1 ? "source" : "sources"}`}
      </span>
    </div>
  );
}
