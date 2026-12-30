import { Hand } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ApprovalRequest } from "./protocol";

function Code({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <pre
      className={cn(
        "max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-background p-3 font-mono text-xs",
        className
      )}
    >
      {children}
    </pre>
  );
}

function describe(request: ApprovalRequest): {
  question: string;
  allow: string;
  isOutside: boolean;
} {
  switch (request.kind) {
    case "command":
      return {
        question: "Run this command?",
        allow: "Run command",
        isOutside: false,
      };
    case "edit":
      return {
        question: `Edit ${request.path}?`,
        allow: "Edit file",
        isOutside: request.isOutside,
      };
    case "write":
      return {
        question: request.isNew
          ? `Create ${request.path}?`
          : `Replace everything in ${request.path}?`,
        allow: request.isNew ? "Create file" : "Replace file",
        isOutside: request.isOutside,
      };
    default:
      return {
        question: `Allow ${request.tool}?`,
        allow: "Allow",
        isOutside: false,
      };
  }
}

function Preview({ request }: { request: ApprovalRequest }) {
  switch (request.kind) {
    case "command":
      return (
        <>
          {request.description && (
            <p className="text-muted-foreground">{request.description}</p>
          )}
          <Code>{request.command}</Code>
          <p className="text-muted-foreground text-xs">
            A command can also change things outside this folder.
          </p>
        </>
      );
    case "edit":
      return (
        <>
          <p className="eyebrow">
            {request.isEveryMatch ? "Before, at every match" : "Before"}
          </p>
          <Code className="border-destructive/40">{request.before}</Code>
          <p className="eyebrow">After</p>
          <Code className="border-primary/40">
            {request.after || "(removed)"}
          </Code>
        </>
      );
    case "write":
      return <Code>{request.content || "(empty)"}</Code>;
    default:
      return <Code>{request.details}</Code>;
  }
}

/** Shows what Claude wants to do. Nothing happens before the person says yes */
export function ApprovalCard({
  request,
  more,
  onAnswer,
}: {
  request: ApprovalRequest;
  /** How many other questions wait after this one */
  more: number;
  onAnswer: (isAllowed: boolean) => void;
}) {
  const { question, allow, isOutside } = describe(request);
  return (
    <section
      aria-label="Claude asks for a yes"
      className="space-y-3 rounded-lg border bg-card p-4 text-sm"
    >
      <h2 className="flex items-start gap-2 font-medium" role="alert">
        <Hand aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span className="break-all">{question}</span>
      </h2>
      {isOutside && (
        <p className="text-destructive">
          This file is outside the folder that you opened.
        </p>
      )}
      <Preview request={request} />
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => onAnswer(true)}>{allow}</Button>
        <Button onClick={() => onAnswer(false)} variant="outline">
          Don't allow
        </Button>
        {more > 0 && (
          <span className="text-muted-foreground text-xs">
            {more} more after this
          </span>
        )}
      </div>
    </section>
  );
}
