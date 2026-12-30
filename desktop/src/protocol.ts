/**
 * Messages between the window and the helper that runs Claude. The Rust side
 * passes them on as lines of JSON without looking inside.
 */

/** What Claude wants to do, shown to the person before it happens */
export type ApprovalRequest = {
  id: string;
  /** Why Claude Code asks, when it says so */
  reason?: string;
} & (
  | {
      kind: "edit";
      path: string;
      isOutside: boolean;
      before: string;
      after: string;
      isEveryMatch: boolean;
    }
  | {
      kind: "write";
      path: string;
      isOutside: boolean;
      content: string;
      isNew: boolean;
    }
  | { kind: "command"; command: string; description?: string }
  | { kind: "other"; tool: string; details: string }
);

export type ToHelper =
  | { type: "send"; text: string }
  | { type: "answer"; id: string; isAllowed: boolean }
  | { type: "stop" };

export type FailureKind = "key" | "credits" | "limit" | "refusal" | "other";

export type FromHelper =
  | { type: "text"; text: string }
  | { type: "step"; id: string; label: string }
  | { type: "step-done"; id: string; detail: string; isError: boolean }
  | { type: "approval"; request: ApprovalRequest }
  /** Nobody has to answer any more, for example after a stop */
  | { type: "approval-closed"; id: string }
  | { type: "done"; costUsd: number; isStopped: boolean }
  | { type: "failed"; kind: FailureKind; code?: string }
  /** Sent by the Rust side when the helper ended by itself */
  | { type: "closed" };
