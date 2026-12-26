/** Shows a workflow that the agent wants to start in the approval gate */
import { getActionApproval } from "@/lib/action-approval";
import type { SavedWorkflow } from "@/lib/api-client";
import {
  type ApprovalField,
  type ApprovalItem,
  type ApprovalWording,
  ASK_FIRST_KEY,
} from "@/lib/approval-shared";
import { getWebhookFields } from "@/lib/ticket-launch";

const WORDING: ApprovalWording = {
  verb: "Start",
  doing: "Starting",
  done: "started",
  one: "workflow",
  many: "workflows",
};

const LONG_VALUE = 80;
const MAX_SUMMARY = 80;

function toText(value: unknown): string {
  if (value === undefined || value === null) {
    return "";
  }
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

function getConsequence({ nodes }: SavedWorkflow) {
  const steps = nodes.filter(
    ({ data }) => data.type === "action" && data.enabled !== false
  );
  const asking = steps.filter(
    ({ data }) => data.config?.[ASK_FIRST_KEY] === "true"
  );
  const final = steps.filter(
    (step) =>
      !asking.includes(step) &&
      getActionApproval(step.data.config?.actionType as string)?.isFinal
  );
  if (final.length > 0) {
    return {
      consequence:
        final.length === 1
          ? "It has 1 step that can't be undone and won't ask you again"
          : `It has ${final.length} steps that can't be undone and won't ask you again`,
      isFinal: true,
    };
  }
  return {
    consequence:
      asking.length > 0
        ? "The run asks you again before the steps that you set to ask first"
        : "You can follow the run here",
    isFinal: false,
  };
}

/** The workflow with the input it would get, by the ID of the agent's call */
export function getStartItem(
  toolCallId: string,
  workflow: SavedWorkflow,
  input: Record<string, unknown>
): ApprovalItem {
  const names = new Set([
    ...getWebhookFields(workflow.nodes).map(({ name }) => name),
    ...Object.keys(input),
  ]);
  const fields = [...names].map((name): ApprovalField => {
    const value = toText(input[name]);
    return {
      field: name,
      label: name,
      value,
      isLong: value.length > LONG_VALUE || value.includes("\n"),
      isRequired: false,
      isEditable: true,
    };
  });
  // The input in short, so a wrong value is seen without opening the preview
  const summary = fields
    .map(({ value }) => value.replaceAll("\n", " "))
    .filter(Boolean)
    .join(", ");
  const shown =
    summary.length > MAX_SUMMARY
      ? `${summary.slice(0, MAX_SUMMARY)}...`
      : summary;
  return {
    id: toolCallId,
    target: workflow.name,
    label: shown ? `${workflow.name} · ${shown}` : workflow.name,
    wording: WORDING,
    ...getConsequence(workflow),
    fields,
  };
}

/** Puts the edited texts back. Values that weren't text must stay valid JSON */
export function applyInputEdits(
  input: Record<string, unknown>,
  edits: Record<string, string> = {}
): Record<string, unknown> {
  const edited = { ...input };
  for (const [name, text] of Object.entries(edits)) {
    const before = input[name];
    if (before === undefined || typeof before === "string") {
      edited[name] = text;
      continue;
    }
    try {
      edited[name] = JSON.parse(text);
    } catch {
      throw new Error(`${name} must be valid JSON`);
    }
  }
  return edited;
}
