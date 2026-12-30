/** Shared (client and server) types and rules of the Agent chat */
import type { InferUITools, UIMessage } from "ai";
import type { FeedbackPayload } from "@/components/feedback-buttons";
import type { Canvas } from "./canvas-changes";
import type { clientTools } from "./client-tools";
import type { OnboardingToolName } from "./onboarding";
import type { AgentServerTools } from "./server-tools";

/** What the agent may do alone. The labels are in autonomy-panel.tsx */
export const AUTONOMY_LEVELS = ["look", "ask", "alone"] as const;

export type Autonomy = (typeof AUTONOMY_LEVELS)[number];

export const DEFAULT_AUTONOMY: Autonomy = "ask";

/** Something the agent read. An answer cites it as [kind:id] */
export type AgentSource = {
  /** "workflow:abc123" */
  cite: string;
  title: string;
  kind: "Workflow" | "Run" | "Ticket";
  /** When it last changed, as an ISO date */
  at: string;
  url: string;
  quote?: string;
};

/** Output of a tool that reads. The model gets the data, the page the sources */
export type ReadResult = { data: unknown; sources: AgentSource[] };

export type AgentMessage = UIMessage<
  {
    finishReason?: string;
    /** What the person said about this answer, sent along with the chat */
    feedback?: Pick<FeedbackPayload, "rating" | "reasons" | "note">;
  },
  never,
  InferUITools<AgentServerTools & typeof clientTools>
>;

export type AgentPart = AgentMessage["parts"][number];

export type StartWorkflowPart = Extract<
  AgentPart,
  { type: "tool-start_workflow" }
>;

export type ChangeWorkflowPart = Extract<
  AgentPart,
  { type: "tool-change_workflow" }
>;

export type ChangeWorkflowOutput = NonNullable<ChangeWorkflowPart["output"]>;

export type ProposePlanPart = Extract<AgentPart, { type: "tool-propose_plan" }>;

/** A card of the project setup */
export type OnboardingPart = Extract<
  AgentPart,
  { type: `tool-${OnboardingToolName}` }
>;

export type AgentRequest = {
  messages: AgentMessage[];
  autonomy: Autonomy;
  timeZone: string;
  /** The workflow that is open on the page */
  canvas?: Canvas;
};

/** Why there is no answer, in words for the person */
export type AgentFailure = {
  title: string;
  reason: string;
  kind: "error" | "refusal" | "limit";
  code?: string;
  /** The person has to sign in again before a retry can work */
  isSignedOut?: boolean;
};

/** Reads the failure that the server put in an error message */
export function parseFailure(error: Error): AgentFailure {
  try {
    const failure = JSON.parse(error.message) as AgentFailure;
    if (failure.title && failure.reason) {
      return failure;
    }
  } catch {
    // Not from the agent's own API, for example a lost connection
  }
  return {
    title: "The answer didn't arrive",
    reason: "The connection to the server was lost.",
    kind: "error",
    code: error.message.slice(0, 200),
  };
}
