/**
 * Running one step on its own. Shared by the dialog, which asks for the values
 * the step needs, and the execute route, which checks them.
 */
import {
  type ActionConfigFieldBase,
  findActionById,
  flattenConfigFields,
} from "@/plugins";
import type { WorkflowNode } from "./workflow-store";

export type SingleNodeRunRequest = {
  nodeId: string;
  /** Values for references to earlier steps, keyed by the full {{@...}} text */
  referenceValues: Record<string, string>;
  /** Values for required settings that are empty, for this run only */
  fieldValues: Record<string, string>;
  /** Payload for a trigger */
  input?: Record<string, unknown>;
};

export type NodeReference = {
  /** The full reference, for example {{@abc:Get Issue.title}} */
  reference: string;
  label: string;
  /** Labels of the settings that use it */
  usedIn: string[];
};

// Same pattern as the workflow executor
const REFERENCE_PATTERN = /\{\{@([^:]+):([^}]+)\}\}/g;

// Marks a single-step run in the stored execution input
export const SINGLE_NODE_RUN_KEY = "_singleNodeRun";

// Settings of the built-in actions, which are not in the plugin registry
const SYSTEM_ACTION_FIELDS: Record<string, ActionConfigFieldBase[]> = {
  "HTTP Request": [
    { key: "endpoint", label: "URL", type: "template-input", required: true },
    { key: "httpHeaders", label: "Headers (JSON)", type: "template-textarea" },
    { key: "httpBody", label: "Body (JSON)", type: "template-textarea" },
  ],
  "Database Query": [
    {
      key: "dbQuery",
      label: "SQL Query",
      type: "template-textarea",
      required: true,
    },
  ],
  Condition: [
    {
      key: "condition",
      label: "Condition Expression",
      type: "template-input",
      required: true,
    },
  ],
  "Data Mapper": [
    {
      key: "mapperList",
      label: "List",
      type: "template-input",
      required: true,
    },
    {
      key: "mapperTemplate",
      label: "Template for Each Item",
      type: "template-textarea",
      required: true,
    },
    {
      key: "mapperEmptyText",
      label: "Text When the List Is Empty",
      type: "template-input",
    },
    {
      key: "mapperFields",
      label: "Fields for Each Item",
      type: "template-textarea",
      required: true,
    },
  ],
  "Update Ticket": [
    {
      key: "ticketReference",
      label: "Ticket",
      type: "template-input",
      required: true,
    },
    { key: "ticketComment", label: "Comment", type: "template-textarea" },
  ],
  "Save Diagram": [
    {
      key: "diagramJson",
      label: "Diagram",
      type: "template-textarea",
      required: true,
    },
  ],
};

function isBlank(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "")
  );
}

/** The settings that the step uses with its current configuration */
function getActiveFields(node: WorkflowNode): ActionConfigFieldBase[] {
  const config = node.data.config ?? {};
  const actionType = config.actionType as string | undefined;
  if (node.data.type !== "action" || !actionType) {
    return [];
  }

  const fields =
    SYSTEM_ACTION_FIELDS[actionType] ??
    flattenConfigFields(findActionById(actionType)?.configFields ?? []);

  return fields.filter((field) => {
    if (field.key === "httpBody" && config.httpMethod === "GET") {
      return false;
    }
    if (field.key === "mapperFields") {
      return config.mapperOutput === "list";
    }
    if (field.key === "mapperTemplate" || field.key === "mapperEmptyText") {
      return config.mapperOutput !== "list";
    }
    return (
      !field.showWhen || config[field.showWhen.field] === field.showWhen.equals
    );
  });
}

export function getNodeName(node: WorkflowNode): string {
  if (node.data.label) {
    return node.data.label;
  }
  const config = node.data.config ?? {};
  if (node.data.type === "trigger") {
    return (config.triggerType as string) || "Trigger";
  }
  const actionType = config.actionType as string | undefined;
  return findActionById(actionType)?.label || actionType || "Step";
}

// The reference keeps the name the step had when it was inserted
function getReferenceLabel(
  nodeId: string,
  path: string,
  nodes: WorkflowNode[]
): string {
  const source = nodes.find((n) => n.id === nodeId);
  if (!source) {
    return path;
  }
  const dotIndex = path.indexOf(".");
  return getNodeName(source) + (dotIndex === -1 ? "" : path.slice(dotIndex));
}

/** The references to earlier steps that need a value, each listed once */
export function getNodeReferences(
  node: WorkflowNode,
  nodes: WorkflowNode[]
): NodeReference[] {
  const references = new Map<string, NodeReference>();

  for (const field of getActiveFields(node)) {
    const value = node.data.config?.[field.key];
    const matches =
      typeof value === "string" ? value.matchAll(REFERENCE_PATTERN) : [];
    for (const [reference, nodeId, path] of matches) {
      const entry = references.get(reference) ?? {
        reference,
        label: getReferenceLabel(nodeId, path, nodes),
        usedIn: [],
      };
      if (!entry.usedIn.includes(field.label)) {
        entry.usedIn.push(field.label);
      }
      references.set(reference, entry);
    }
  }

  return Array.from(references.values());
}

/** Required settings that have no value yet */
export function getEmptyRequiredFields(
  node: WorkflowNode
): ActionConfigFieldBase[] {
  return getActiveFields(node).filter(
    (field) => field.required && isBlank(node.data.config?.[field.key])
  );
}

/** Labels of required settings that would still be blank with these values */
export function getBlankRequiredLabels(
  node: WorkflowNode,
  { referenceValues, fieldValues }: SingleNodeRunRequest
): string[] {
  return getActiveFields(node)
    .filter((field) => {
      if (!field.required) {
        return false;
      }
      const value = node.data.config?.[field.key];
      if (isBlank(value)) {
        return isBlank(fieldValues[field.key]);
      }
      return (
        typeof value === "string" &&
        isBlank(
          value.replace(
            REFERENCE_PATTERN,
            (reference) => referenceValues[reference] ?? ""
          )
        )
      );
    })
    .map((field) => field.label);
}

/** Fills empty required settings. Settings that have a value never change. */
export function fillEmptyRequiredFields(
  node: WorkflowNode,
  fieldValues: Record<string, string>
): WorkflowNode {
  const config = { ...node.data.config };
  for (const { key } of getEmptyRequiredFields(node)) {
    if (typeof fieldValues[key] === "string") {
      config[key] = fieldValues[key];
    }
  }
  return { ...node, data: { ...node.data, config } };
}

/** Adds the marker that the Runs tab uses to recognise a single-step run */
export function markSingleNodeRun(
  input: Record<string, unknown>,
  node: WorkflowNode
): Record<string, unknown> {
  return {
    ...input,
    [SINGLE_NODE_RUN_KEY]: { nodeId: node.id, nodeName: getNodeName(node) },
  };
}

/** The step's name if this execution ran a single step, otherwise null */
export function getSingleNodeRunName(input: unknown): string | null {
  const marker = (input as Record<string, unknown> | null | undefined)?.[
    SINGLE_NODE_RUN_KEY
  ] as { nodeName?: unknown } | undefined;
  return typeof marker?.nodeName === "string" ? marker.nodeName : null;
}
