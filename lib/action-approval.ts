/** Which actions can ask first, and what the approval gate says about them */
import {
  type ActionConfigFieldBase,
  findActionById,
  flattenConfigFields,
} from "@/plugins";
import type { ActionApproval } from "@/plugins/registry";
import {
  type ApprovalField,
  type ApprovalItem,
  ASK_FIRST_KEY,
} from "./approval-shared";
import { redactSensitiveData } from "./utils/redact";

type Config = Record<string, unknown>;

// Built-in actions, which are not in the plugin registry. What they do depends
// on the request or query, so they don't ask unless someone turns it on.
const SYSTEM_ACTIONS: Record<
  string,
  { approval: ActionApproval; fields: ActionConfigFieldBase[] }
> = {
  "HTTP Request": {
    approval: {
      wording: {
        verb: "Send",
        doing: "Sending",
        done: "sent",
        one: "HTTP request",
        many: "HTTP requests",
      },
      consequence: "Whether this can be undone depends on the service",
      isFinal: false,
      targetFields: ["endpoint"],
      editableFields: ["httpBody"],
    },
    fields: [
      { key: "httpMethod", label: "Method", type: "text" },
      { key: "endpoint", label: "URL", type: "text" },
      { key: "httpBody", label: "Body (JSON)", type: "template-textarea" },
    ],
  },
  "Database Query": {
    approval: {
      wording: {
        verb: "Run",
        doing: "Running",
        done: "run",
        one: "database query",
        many: "database queries",
      },
      consequence: "Changes made by a query can't be undone from here",
      isFinal: false,
      targetFields: [],
      editableFields: ["dbQuery"],
    },
    fields: [
      {
        key: "dbQuery",
        label: "SQL Query",
        type: "template-textarea",
        required: true,
      },
    ],
  },
};

// For a step that asks first although its action doesn't describe itself
const FALLBACK_APPROVAL: ActionApproval = {
  wording: {
    verb: "Run",
    doing: "Running",
    done: "run",
    one: "step",
    many: "steps",
  },
  consequence: "This may not be possible to undo",
  isFinal: false,
  targetFields: [],
  editableFields: [],
};

/** How the action asks first, or undefined when it never needs to */
export function getActionApproval(
  actionType: string | undefined
): ActionApproval | undefined {
  return actionType
    ? (SYSTEM_ACTIONS[actionType]?.approval ??
        findActionById(actionType)?.approval)
    : undefined;
}

/** New steps that can't be undone ask first, until someone turns it off */
export function getDefaultAskFirst(
  actionType: string | undefined
): "true" | undefined {
  return getActionApproval(actionType)?.isFinal ? "true" : undefined;
}

function toText(value: unknown): string {
  return value === undefined || value === null ? "" : String(value).trim();
}

/** Describes a step for the approval gate, with its references filled in */
export function getApprovalItem(step: {
  id: string;
  name: string;
  config: Config;
  /** Name of the connection, for actions whose target is part of it */
  connectionName?: string;
}): ApprovalItem {
  const { id, name, config, connectionName } = step;
  const actionType = toText(config.actionType);
  const { wording, consequence, isFinal, targetFields, titleField, ...rest } =
    getActionApproval(actionType) ?? FALLBACK_APPROVAL;
  // Hides values that are never shown in the logs either
  const read = (key: string) =>
    toText(redactSensitiveData({ [key]: config[key] })[key]);

  const actionFields =
    SYSTEM_ACTIONS[actionType]?.fields ??
    flattenConfigFields(findActionById(actionType)?.configFields ?? []);
  const fields = actionFields
    .filter(
      ({ showWhen }) => !showWhen || config[showWhen.field] === showWhen.equals
    )
    .map((field): ApprovalField => {
      const value = read(field.key);
      return {
        field: field.key,
        label: field.label,
        value:
          field.options?.find((option) => option.value === value)?.label ??
          value,
        isLong: field.type === "template-textarea",
        isRequired: field.required ?? false,
        isEditable: rest.editableFields.includes(field.key),
      };
    })
    .filter(({ value, isEditable }) => value !== "" || isEditable);

  const target =
    targetFields.map(read).filter(Boolean).join(", ") || connectionName || name;
  const title = titleField ? read(titleField) : "";

  return {
    id,
    target,
    label: title ? `${target} · ${title}` : target,
    wording,
    consequence,
    isFinal,
    fields,
  };
}

/** Adds the default to a step that was just created with its action */
export function withDefaultAskFirst(config: Config): Config {
  const askFirst = getDefaultAskFirst(toText(config.actionType));
  return askFirst && config[ASK_FIRST_KEY] === undefined
    ? { ...config, [ASK_FIRST_KEY]: askFirst }
    : config;
}
