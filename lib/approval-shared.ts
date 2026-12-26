/**
 * The approval gate: a run pauses before a step that can't be undone, shows
 * what the step will do and waits for a yes. Shared by the workflow, the API
 * and the screens, so it must not import server code or the plugin registry.
 */

/** Setting of a step that makes the run ask first. Its value is "true". */
export const ASK_FIRST_KEY = "askFirst";

/** Node type of a gate in the execution logs */
export const APPROVAL_NODE_TYPE = "approval-gate";

/** How to talk about an action: "Send 2 emails", "Sending", "2 emails sent" */
export type ApprovalWording = {
  /** "Send" */
  verb: string;
  /** "Sending" */
  doing: string;
  /** "sent" */
  done: string;
  /** "email" */
  one: string;
  /** "emails" */
  many: string;
};

export type ApprovalField = {
  /** Name of the setting, for example "emailBody" */
  field: string;
  label: string;
  value: string;
  isLong: boolean;
  isRequired: boolean;
  /** Can be changed with "Edit first" */
  isEditable: boolean;
};

export type ApprovalItem = {
  /** ID of the step's node */
  id: string;
  /** Who or what it acts on, in full */
  target: string;
  /** The target with the subject or title, if there is one */
  label: string;
  wording: ApprovalWording;
  /** One line that says whether it can be undone */
  consequence: string;
  isFinal: boolean;
  /** What will be sent or changed */
  fields: ApprovalField[];
};

/** Changed settings by node ID and field */
export type ApprovalEdits = Record<string, Record<string, string>>;

/** What the person decided. Steps that are not in approvedIds are skipped. */
export type ApprovalDecision = {
  approvedIds: string[];
  edits: ApprovalEdits;
};

export type ApprovalOutcome = ApprovalDecision & {
  answeredBy: string;
  /** Approved steps that failed. Set once all of them have ended. */
  failedIds?: string[];
};

export type ApprovalStatus = "waiting" | "running" | "success";

export type Approval = {
  id: string;
  executionId: string;
  status: ApprovalStatus;
  items: ApprovalItem[];
  outcome: ApprovalOutcome | null;
  startedAt: string;
};

export function getApprovalToken(approvalId: string): string {
  return `approval:${approvalId}`;
}

function joinWords(parts: string[]): string {
  return parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** Counts per kind of action. Kinds without a selected item are left out. */
function countActions(items: ApprovalItem[], ids: string[]) {
  const groups = new Map<string, { wording: ApprovalWording; count: number }>();
  for (const { id, wording } of items) {
    const key = `${wording.verb} ${wording.one}`;
    const group = groups.get(key) ?? { wording, count: 0 };
    group.count += ids.includes(id) ? 1 : 0;
    groups.set(key, group);
  }
  const all = [...groups.values()];
  const selected = all.filter(({ count }) => count > 0);
  return selected.length > 0 ? selected : all.slice(0, 1);
}

function describe(
  items: ApprovalItem[],
  ids: string[],
  form: "verb" | "doing" | "done"
): string {
  const objectsByWord = new Map<string, string[]>();
  for (const { wording, count } of countActions(items, ids)) {
    const objects = objectsByWord.get(wording[form]) ?? [];
    objects.push(`${count} ${count === 1 ? wording.one : wording.many}`);
    objectsByWord.set(wording[form], objects);
  }
  return joinWords(
    [...objectsByWord].map(([word, objects], index) =>
      form === "done"
        ? `${joinWords(objects)} ${word}`
        : `${index === 0 ? word : lowerFirst(word)} ${joinWords(objects)}`
    )
  );
}

/** "Send 2 emails" */
export function describeAction(items: ApprovalItem[], ids: string[]): string {
  return describe(items, ids, "verb");
}

/** "Sending 2 emails" */
export function describeProgress(items: ApprovalItem[], ids: string[]): string {
  return describe(items, ids, "doing");
}

/** "Save and send 2 emails" */
export function describeSave(items: ApprovalItem[], ids: string[]): string {
  return `Save and ${lowerFirst(describeAction(items, ids))}`;
}

/** The only value the items have in common, otherwise null */
function getSharedWord(
  items: ApprovalItem[],
  form: "verb" | "done"
): string | null {
  const words = new Set(items.map(({ wording }) => wording[form]));
  return words.size === 1 ? items[0].wording[form] : null;
}

/** "Don't send" */
export function describeDecline(items: ApprovalItem[]): string {
  const verb = getSharedWord(items, "verb");
  return `Don't ${verb ? lowerFirst(verb) : "do this"}`;
}

/** One line that says whether the selected items can be undone */
export function getConsequence(
  items: ApprovalItem[],
  ids: string[]
): { text: string; isFinal: boolean } {
  const selected = items.filter(({ id }) => ids.includes(id));
  const relevant = selected.length > 0 ? selected : items;
  const final = relevant.filter(({ isFinal }) => isFinal);
  const lines = new Set(relevant.map(({ consequence }) => consequence));
  if (lines.size === 1) {
    return { text: relevant[0].consequence, isFinal: final.length > 0 };
  }
  if (final.length === 0) {
    return { text: "You may not be able to undo all of this", isFinal: false };
  }
  return {
    text:
      final.length === relevant.length
        ? "None of this can be undone from here"
        : `${final.length} of these ${relevant.length} can't be undone from here`,
    isFinal: true,
  };
}

/** "Approved · 2 emails sent · Hart & Co skipped" */
export function getApprovalRecord(
  items: ApprovalItem[],
  { approvedIds, edits, failedIds = [] }: ApprovalOutcome
): string {
  if (approvedIds.length === 0) {
    return `Declined · nothing was ${getSharedWord(items, "done") ?? "done"}`;
  }
  const doneIds = approvedIds.filter((id) => !failedIds.includes(id));
  const name = (ids: string[], result: string) =>
    items
      .filter(({ id }) => ids.includes(id))
      .map(({ target }) => `${target} ${result}`);
  const skippedIds = items
    .map(({ id }) => id)
    .filter((id) => !approvedIds.includes(id));

  return [
    Object.keys(edits).length > 0 ? "Approved with edits" : "Approved",
    ...(doneIds.length > 0 ? [describe(items, doneIds, "done")] : []),
    ...name(failedIds, "failed"),
    ...name(skippedIds, "skipped"),
  ].join(" · ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The edits to one item that change something, or a message */
function parseItemEdits(
  item: ApprovalItem,
  values: Record<string, unknown>
): Record<string, string> | string {
  const changes: Record<string, string> = {};
  for (const [name, value] of Object.entries(values)) {
    const field = item.fields.find((entry) => entry.field === name);
    if (!field?.isEditable || typeof value !== "string") {
      return "The answer changes something that can't be edited";
    }
    if (field.isRequired && value.trim() === "") {
      return `${field.label} can't be empty`;
    }
    if (value !== field.value) {
      changes[name] = value;
    }
  }
  return changes;
}

/**
 * Checks a decision from outside against the items it is about. Keeps only
 * edits that change something. Returns a message when it can't be used.
 */
export function parseDecision(
  items: ApprovalItem[],
  body: unknown
): ApprovalDecision | string {
  const { approvedIds, edits = {} } = isRecord(body) ? body : {};
  if (!(Array.isArray(approvedIds) && isRecord(edits))) {
    return "The answer is not valid";
  }
  if (approvedIds.some((id) => !items.some((item) => item.id === id))) {
    return "The answer names a step that is not waiting for approval";
  }

  const approved = items.filter(({ id }) => approvedIds.includes(id));
  const changes: ApprovalEdits = {};
  for (const item of approved) {
    const values = edits[item.id];
    if (!isRecord(values)) {
      continue;
    }
    const itemChanges = parseItemEdits(item, values);
    if (typeof itemChanges === "string") {
      return itemChanges;
    }
    if (Object.keys(itemChanges).length > 0) {
      changes[item.id] = itemChanges;
    }
  }
  return { approvedIds: approved.map(({ id }) => id), edits: changes };
}
