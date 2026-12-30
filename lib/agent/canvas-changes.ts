/** What the agent sees of the workflow on the canvas, and how it changes it */
import { nanoid } from "nanoid";
import { z } from "zod";
import { withDefaultAskFirst } from "@/lib/action-approval";
import {
  updateTemplatesInConfig,
  type WorkflowEdge,
  type WorkflowNode,
} from "@/lib/workflow-store";
import { findActionById } from "@/plugins";

/** Actions that are not in the plugin registry */
const BUILT_IN_ACTIONS = [
  "Database Query",
  "HTTP Request",
  "Condition",
  "Data Mapper",
  "Update Ticket",
  "Save Diagram",
];

const STEP_DISTANCE = 250;
const FIRST_POSITION = { x: 100, y: 200 };
const REFERENCE = /\{\{@([^:}]+):/g;

const stepId = z.string().describe("The step's id");

export const canvasChangeSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("add_step"),
    id: z.string().describe("A new, short and readable id, such as send-email"),
    label: z.string(),
    description: z.string().optional(),
    config: z
      .record(z.string(), z.string())
      .describe("Settings, with triggerType or actionType. All are strings"),
  }),
  z.object({
    op: z.literal("update_step"),
    id: stepId,
    label: z.string().optional(),
    description: z.string().optional(),
    config: z
      .record(z.string(), z.string().nullable())
      .optional()
      .describe("Only the settings that change. Null takes a setting away"),
    enabled: z.boolean().optional().describe("False skips the step in runs"),
  }),
  z.object({ op: z.literal("remove_step"), id: stepId }),
  z.object({
    op: z.literal("move_step"),
    id: stepId,
    x: z.number(),
    y: z.number(),
  }),
  z.object({ op: z.literal("connect"), from: stepId, to: stepId }),
  z.object({ op: z.literal("disconnect"), from: stepId, to: stepId }),
  z.object({
    op: z.literal("rename_workflow"),
    name: z.string().optional(),
    description: z.string().optional(),
  }),
]);

export type CanvasChange = z.infer<typeof canvasChangeSchema>;

export const canvasSchema = z.object({
  workflowId: z.string(),
  name: z.string(),
  canEdit: z.boolean(),
  steps: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      description: z.string().optional(),
      config: z.record(z.string(), z.unknown()),
      isOff: z.boolean().optional(),
      isSelected: z.boolean().optional(),
      x: z.number(),
      y: z.number(),
    })
  ),
  connections: z.array(z.object({ from: z.string(), to: z.string() })),
});

/** The open workflow as it is on the canvas, saved or not */
export type Canvas = z.infer<typeof canvasSchema>;

export type CanvasWorkflow = {
  name: string;
  description?: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
};

type AppliedChanges = {
  workflow: CanvasWorkflow;
  /** What was done, 1 line each */
  done: string[];
  /** What the person may have to look at */
  notes: string[];
};

/** Changes that can't be made. Then none of them is made */
export class CanvasChangeError extends Error {}

function isTrigger({ data }: WorkflowNode): boolean {
  return data.type === "trigger";
}

function getName({ data }: WorkflowNode): string {
  const actionType = data.config?.actionType as string | undefined;
  return (
    data.label ||
    findActionById(actionType)?.label ||
    actionType ||
    (data.type === "trigger" ? "Trigger" : "Step")
  );
}

/** Checks the action, and gives an older name of it the current one */
function readActionType(config: Record<string, unknown>): string {
  const actionType = String(config.actionType ?? "");
  const id = BUILT_IN_ACTIONS.includes(actionType)
    ? actionType
    : findActionById(actionType)?.id;
  if (!id) {
    throw new CanvasChangeError(`There is no action "${actionType}"`);
  }
  return id;
}

/** Makes the changes one by one on a copy of the workflow */
class CanvasEdit {
  private workflow: CanvasWorkflow;
  private readonly added: string[] = [];
  private readonly touched = new Set<string>();
  private readonly done: string[] = [];

  constructor(workflow: CanvasWorkflow) {
    this.workflow = {
      ...workflow,
      // The placeholder of an empty canvas isn't a step
      nodes: workflow.nodes.filter(({ type }) => type !== "add"),
    };
  }

  private getStep(id: string): WorkflowNode {
    const step = this.workflow.nodes.find((node) => node.id === id);
    if (!step) {
      throw new CanvasChangeError(`There is no step with the id "${id}"`);
    }
    return step;
  }

  private setNodes(change: (node: WorkflowNode) => WorkflowNode) {
    this.workflow.nodes = this.workflow.nodes.map(change);
  }

  private addStep(change: Extract<CanvasChange, { op: "add_step" }>) {
    const { id, label, description, config } = change;
    if (this.workflow.nodes.some((node) => node.id === id)) {
      throw new CanvasChangeError(
        `There already is a step with the id "${id}"`
      );
    }
    const type = config.triggerType ? "trigger" : "action";
    if (type === "trigger" && this.workflow.nodes.some(isTrigger)) {
      throw new CanvasChangeError(
        "There already is a trigger. Change it with update_step"
      );
    }
    const step: WorkflowNode = {
      id,
      type,
      position: FIRST_POSITION,
      data: {
        label,
        description: description ?? "",
        type,
        config:
          type === "trigger"
            ? config
            : withDefaultAskFirst({
                ...config,
                actionType: readActionType(config),
              }),
        status: "idle",
      },
    };
    this.workflow.nodes = [...this.workflow.nodes, step];
    this.added.push(id);
    this.touched.add(id);
    this.done.push(`Added ${getName(step)}`);
  }

  private updateStep(change: Extract<CanvasChange, { op: "update_step" }>) {
    const { id, label, description, enabled } = change;
    const before = this.getStep(id);
    let config: Record<string, unknown> = { ...before.data.config };
    for (const [key, value] of Object.entries(change.config ?? {})) {
      if (value === null) {
        delete config[key];
      } else {
        config[key] = value;
      }
    }
    if (isTrigger(before) && !config.triggerType) {
      throw new CanvasChangeError("A trigger needs a triggerType");
    }
    if (!isTrigger(before) && change.config?.actionType !== undefined) {
      config = withDefaultAskFirst({
        ...config,
        actionType: readActionType(config),
      });
    }
    const after: WorkflowNode = {
      ...before,
      data: {
        ...before.data,
        config,
        label: label ?? before.data.label,
        description: description ?? before.data.description,
        enabled: enabled ?? before.data.enabled,
      },
    };
    this.setNodes((node) => {
      if (node.id === id) {
        return after;
      }
      // References to a step contain its label
      return label && before.data.label
        ? {
            ...node,
            data: {
              ...node.data,
              config: updateTemplatesInConfig(
                node.data.config ?? {},
                id,
                before.data.label,
                label
              ),
            },
          }
        : node;
    });
    this.touched.add(id);
    this.done.push(`Changed ${getName(after)}`);
  }

  private removeStep(id: string) {
    const step = this.getStep(id);
    if (isTrigger(step)) {
      throw new CanvasChangeError(
        "The trigger can't be removed. Change it with update_step"
      );
    }
    this.workflow.nodes = this.workflow.nodes.filter((node) => node !== step);
    this.workflow.edges = this.workflow.edges.filter(
      ({ source, target }) => source !== id && target !== id
    );
    this.done.push(`Removed ${getName(step)}`);
  }

  private connect(from: string, to: string) {
    const [source, target] = [this.getStep(from), this.getStep(to)];
    if (isTrigger(target)) {
      throw new CanvasChangeError("Nothing can lead to the trigger");
    }
    if (this.leadsTo(to, from)) {
      throw new CanvasChangeError(
        `Connecting "${from}" to "${to}" would make a loop`
      );
    }
    const isThere = this.workflow.edges.some(
      (edge) => edge.source === from && edge.target === to
    );
    if (isThere) {
      return;
    }
    this.workflow.edges = [
      ...this.workflow.edges,
      { id: nanoid(), source: from, target: to, type: "animated" },
    ];
    if (!(this.added.includes(from) || this.added.includes(to))) {
      this.done.push(`Connected ${getName(source)} to ${getName(target)}`);
    }
  }

  private leadsTo(from: string, to: string): boolean {
    const seen = new Set([from]);
    for (const id of seen) {
      for (const { source, target } of this.workflow.edges) {
        if (source === id) {
          seen.add(target);
        }
      }
    }
    return seen.has(to);
  }

  private disconnect(from: string, to: string) {
    const [source, target] = [this.getStep(from), this.getStep(to)];
    const edges = this.workflow.edges.filter(
      (edge) => edge.source !== from || edge.target !== to
    );
    if (edges.length === this.workflow.edges.length) {
      throw new CanvasChangeError(`"${from}" isn't connected to "${to}"`);
    }
    this.workflow.edges = edges;
    this.done.push(`Disconnected ${getName(source)} from ${getName(target)}`);
  }

  private apply(change: CanvasChange) {
    switch (change.op) {
      case "add_step":
        this.addStep(change);
        break;
      case "update_step":
        this.updateStep(change);
        break;
      case "remove_step":
        this.removeStep(change.id);
        break;
      case "move_step": {
        const { id, x, y } = change;
        const step = this.getStep(id);
        this.setNodes((node) =>
          node === step ? { ...node, position: { x, y } } : node
        );
        this.done.push(`Moved ${getName(step)}`);
        break;
      }
      case "connect":
        this.connect(change.from, change.to);
        break;
      case "disconnect":
        this.disconnect(change.from, change.to);
        break;
      default:
        this.workflow.name = change.name || this.workflow.name;
        this.workflow.description =
          change.description ?? this.workflow.description;
        this.done.push(
          change.name
            ? `Named the workflow ${change.name}`
            : "Changed the description"
        );
    }
  }

  private isTaken(
    { x, y }: { x: number; y: number },
    waiting: Set<string>
  ): boolean {
    return this.workflow.nodes.some(
      ({ id, position }) =>
        !waiting.has(id) &&
        Math.abs(position.x - x) < STEP_DISTANCE * 0.8 &&
        Math.abs(position.y - y) < STEP_DISTANCE * 0.8
    );
  }

  /** Puts a new step right of the step before it, where there is room */
  private place(id: string, waiting: Set<string>) {
    const { edges } = this.workflow;
    const before = edges.find(({ target }) => target === id)?.source;
    const start = before ? this.getStep(before).position : FIRST_POSITION;
    const position = {
      x: start.x + (before ? STEP_DISTANCE : 0),
      y: start.y,
    };
    const isBetween = edges.some(
      ({ source, target }) => source === id && !waiting.has(target)
    );
    if (isBetween && this.isTaken(position, waiting)) {
      // What comes after it makes room
      this.setNodes((node) =>
        node.position.x > start.x && !waiting.has(node.id)
          ? {
              ...node,
              position: {
                x: node.position.x + STEP_DISTANCE,
                y: node.position.y,
              },
            }
          : node
      );
    }
    while (this.isTaken(position, waiting)) {
      position.y += STEP_DISTANCE;
    }
    this.setNodes((node) => (node.id === id ? { ...node, position } : node));
  }

  /** Follows the connections, because a step goes next to the one before it */
  private placeAdded(movedIds: string[]) {
    const waiting = new Set(
      this.workflow.nodes
        .map(({ id }) => id)
        .filter((id) => this.added.includes(id) && !movedIds.includes(id))
    );
    while (waiting.size > 0) {
      const next = [...waiting].find((id) =>
        this.workflow.edges.every(
          ({ source, target }) => target !== id || !waiting.has(source)
        )
      );
      // There are no loops, so one is always next
      if (!next) {
        return;
      }
      this.place(next, waiting);
      waiting.delete(next);
    }
  }

  private check(): string[] {
    const { nodes, edges } = this.workflow;
    if (!nodes.some(isTrigger)) {
      throw new CanvasChangeError(
        "A workflow needs a trigger. Add a step with a triggerType"
      );
    }
    const names = new Map(nodes.map((node) => [node.id, getName(node)]));
    const notes: string[] = [];
    for (const node of nodes) {
      const isConnected = edges.some(({ target }) => target === node.id);
      if (this.added.includes(node.id) && !isTrigger(node) && !isConnected) {
        throw new CanvasChangeError(
          `Nothing leads to the new step "${node.id}". Connect it`
        );
      }
      const missing = [
        ...JSON.stringify(node.data.config ?? {}).matchAll(REFERENCE),
      ].some(([, id]) => !names.has(id));
      if (missing && this.touched.has(node.id)) {
        throw new CanvasChangeError(
          `"${node.id}" uses the output of a step that doesn't exist`
        );
      }
      if (missing) {
        notes.push(`${getName(node)} uses the output of a step that is gone`);
      }
    }
    return notes;
  }

  run(changes: CanvasChange[]): AppliedChanges {
    for (const change of changes) {
      this.apply(change);
    }
    const notes = this.check();
    this.placeAdded(
      changes.flatMap((change) => (change.op === "move_step" ? change.id : []))
    );
    return { workflow: this.workflow, done: this.done, notes };
  }
}

/** Makes all changes or, when one can't be made, throws and makes none */
export function applyCanvasChanges(
  workflow: CanvasWorkflow,
  changes: CanvasChange[]
): AppliedChanges {
  return new CanvasEdit(workflow).run(changes);
}

export function toCanvas(
  workflowId: string,
  { name, nodes, edges }: CanvasWorkflow,
  canEdit: boolean
): Canvas {
  return {
    workflowId,
    name,
    canEdit,
    steps: nodes
      .filter(({ type }) => type !== "add")
      .map(({ id, data, position, selected }) => ({
        id,
        label: data.label,
        description: data.description || undefined,
        config: data.config ?? {},
        isOff: data.enabled === false || undefined,
        isSelected: selected || undefined,
        x: Math.round(position.x),
        y: Math.round(position.y),
      })),
    connections: edges.map(({ source, target }) => ({
      from: source,
      to: target,
    })),
  };
}
