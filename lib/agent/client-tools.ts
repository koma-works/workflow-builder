/**
 * Tools that run on the person's side, not on the server. The server only
 * describes them to the model. The page runs them, in agent-chat-store.ts,
 * after the person agreed. Changes to the canvas are made without asking,
 * because the person sees them and can undo them.
 *
 * Every tool that changes something belongs here, so that it uses the person's
 * own session and never runs without their page. A tool that needs their
 * computer, for example in a desktop app, belongs here too: describe it, run it
 * in the store, and offer it only when the page says that it can run it.
 */
import { type ToolSet, tool } from "ai";
import { z } from "zod";
import type { Autonomy } from "./agent-shared";
import { canvasChangeSchema } from "./canvas-changes";
import { onboardingTools } from "./onboarding";

export const clientTools = {
  ...onboardingTools,
  propose_plan: tool({
    description:
      "Show the person a plan before you do a job with 2 or more actions, such as starting several workflows in order. They can change steps, start it, or do it themselves. Not for questions, and not for starting 1 workflow.",
    inputSchema: z.object({
      goal: z
        .string()
        .describe("The job said back with the details filled in, 1 sentence"),
      steps: z
        .array(z.string())
        .min(1)
        .max(8)
        .describe("Plain words, 1 action each, in order"),
      uses: z
        .array(z.string())
        .optional()
        .describe("Names of the workflows, tickets or repositories it touches"),
    }),
    outputSchema: z.discriminatedUnion("status", [
      z.object({
        status: z.literal("approved"),
        steps: z
          .array(z.string())
          .describe("The steps as the person left them"),
      }),
      z.object({ status: z.literal("declined"), reason: z.string() }),
    ]),
  }),
  change_workflow: tool({
    description:
      "Change the workflow that is open on the person's canvas, or make a new one. The canvas shows it at once and it is saved. All changes in a call are made in order, or none when one can't be made, and then you get the reason. The person can undo it.",
    inputSchema: z.object({
      workflowId: z
        .string()
        .describe(
          'The id of the open workflow, or "new" to make a new one and open it'
        ),
      changes: z.array(canvasChangeSchema).min(1),
    }),
    outputSchema: z.discriminatedUnion("status", [
      z.object({
        status: z.literal("changed"),
        workflowId: z.string(),
        workflowName: z.string(),
        isNew: z.boolean(),
        done: z.array(z.string()),
        notes: z.array(z.string()),
      }),
      z.object({ status: z.literal("declined"), reason: z.string() }),
      z.object({ status: z.literal("failed"), reason: z.string() }),
    ]),
  }),
  start_workflow: tool({
    description:
      "Start a run of a workflow. Depending on their setting, the person is asked first and can change the input, so don't ask for permission in your own words. Call get_workflow first to learn which input it needs. Never invent input values. Returns as soon as the run has started, not when it ends.",
    inputSchema: z.object({
      workflowId: z.string(),
      input: z
        .record(z.string(), z.unknown())
        .describe("Input values by field name. Empty when it needs none"),
    }),
    outputSchema: z.discriminatedUnion("status", [
      z.object({
        status: z.literal("started"),
        runId: z.string(),
        workflowName: z.string(),
        input: z.record(z.string(), z.unknown()),
        startedBy: z.enum(["agent", "person"]),
        startedAt: z.string(),
      }),
      z.object({ status: z.literal("declined"), reason: z.string() }),
      z.object({ status: z.literal("failed"), reason: z.string() }),
    ]),
  }),
};

/** The client tools that the person's setting allows */
export function getClientTools(autonomy: Autonomy): ToolSet {
  return autonomy === "look" ? {} : clientTools;
}

export function isClientToolPart(type: string): boolean {
  return type.startsWith("tool-") && type.slice("tool-".length) in clientTools;
}
