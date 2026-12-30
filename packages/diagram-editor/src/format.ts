/** The JSON format of a diagram. No React here, so servers can use it too. */

export const DIAGRAM_TONES = [
  "neutral",
  "blue",
  "amber",
  "green",
  "purple",
] as const;

export type DiagramTone = (typeof DIAGRAM_TONES)[number];

/** A dashed frame around related nodes */
export type DiagramGroup = {
  label: string;
  tone: DiagramTone;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** A box the user can select */
export type DiagramNode = {
  id: string;
  title: string;
  subtitle: string;
  /** Third, smaller line in the box */
  note: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Draws a stack of boxes, for something that runs many times in parallel */
  stacked?: boolean;
  /** Shown below the diagram while the node is selected */
  description?: string;
  /** Short remark next to the description */
  footnote?: string;
};

/** An arrow. The path uses the same coordinates as the nodes. */
export type DiagramEdge = {
  id: string;
  /** An SVG path. The editor bends only straight lines: M, L, H and V. */
  path: string;
  tone: DiagramTone;
  dashed?: boolean;
  /** Adds an arrowhead at the start too */
  bidirectional?: boolean;
  label: { text: string; x: number; y: number; tone?: DiagramTone };
};

export type DiagramLegendItem =
  | { label: string; kind: "line"; tone: DiagramTone; dashed?: boolean }
  | { label: string; kind: "stack" };

export type DiagramData = {
  /** Name of the diagram, also read out by screen readers */
  title: string;
  width: number;
  height: number;
  groups: DiagramGroup[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  legend: DiagramLegendItem[];
};

export type ParseResult =
  | { ok: true; diagram: DiagramData }
  | { ok: false; errors: string[] };

const MAX_ITEMS = 500;
const MAX_TEXT = 4000;
const MAX_COORDINATE = 20_000;
const MAX_ERRORS = 20;
const SVG_PATH = /^\s*M[MLHVCSQTAZmlhvcsqtaz\d\s,.+-]*$/;

type Fields = Record<string, unknown>;

/** Collects everything that is wrong, so it can be fixed in one go */
class Reader {
  readonly errors: string[] = [];

  fail(path: string, problem: string) {
    this.errors.push(path ? `${path} ${problem}` : problem);
  }

  object(value: unknown, path: string, known: string[]): Fields {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      this.fail(path || "The diagram", "must be an object");
      return {};
    }
    const prefix = path ? `${path}.` : "";
    for (const key of Object.keys(value)) {
      if (!known.includes(key)) {
        this.fail(`${prefix}${key}`, "is not a known field");
      }
    }
    return value as Fields;
  }

  list<T>(
    value: unknown,
    path: string,
    read: (item: unknown, path: string) => T
  ): T[] {
    if (!Array.isArray(value)) {
      this.fail(path, "must be a list");
      return [];
    }
    if (value.length > MAX_ITEMS) {
      this.fail(path, `can have at most ${MAX_ITEMS} items`);
      return [];
    }
    return value.map((item, index) => read(item, `${path}[${index}]`));
  }

  text(value: unknown, path: string, isRequired = false): string {
    if (typeof value !== "string") {
      this.fail(path, "must be text");
      return "";
    }
    if (isRequired && !value.trim()) {
      this.fail(path, "can't be empty");
    }
    if (value.length > MAX_TEXT) {
      this.fail(path, `can have at most ${MAX_TEXT} characters`);
    }
    return value;
  }

  number(value: unknown, path: string, isSize = false): number {
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      Math.abs(value) > MAX_COORDINATE
    ) {
      this.fail(path, `must be a number up to ${MAX_COORDINATE}`);
      return 0;
    }
    if (isSize && value <= 0) {
      this.fail(path, "must be more than 0");
    }
    return value;
  }

  tone(value: unknown, path: string): DiagramTone {
    const tone = DIAGRAM_TONES.find((known) => known === value);
    if (!tone) {
      this.fail(path, `must be one of ${DIAGRAM_TONES.join(", ")}`);
      return "neutral";
    }
    return tone;
  }

  /** Leaves a flag out when it is off, so the JSON stays short */
  flag<K extends string>(
    fields: Fields,
    key: K,
    path: string
  ): { [P in K]?: boolean } {
    const value = fields[key];
    if (value !== undefined && typeof value !== "boolean") {
      this.fail(`${path}.${key}`, "must be true or false");
    }
    return (value === true ? { [key]: true } : {}) as { [P in K]?: boolean };
  }

  optionalText<K extends string>(
    fields: Fields,
    key: K,
    path: string
  ): { [P in K]?: string } {
    const value = fields[key];
    return (
      value === undefined ? {} : { [key]: this.text(value, `${path}.${key}`) }
    ) as { [P in K]?: string };
  }

  rect(fields: Fields, path: string) {
    return {
      x: this.number(fields.x, `${path}.x`),
      y: this.number(fields.y, `${path}.y`),
      width: this.number(fields.width, `${path}.width`, true),
      height: this.number(fields.height, `${path}.height`, true),
    };
  }

  uniqueIds(items: { id: string }[], path: string) {
    const seen = new Set<string>();
    for (const [index, { id }] of items.entries()) {
      if (id && seen.has(id)) {
        this.fail(`${path}[${index}].id`, `"${id}" is used more than once`);
      }
      seen.add(id);
    }
  }
}

const RECT_FIELDS = ["x", "y", "width", "height"];

function readGroup(reader: Reader, value: unknown, path: string): DiagramGroup {
  const fields = reader.object(value, path, ["label", "tone", ...RECT_FIELDS]);
  return {
    label: reader.text(fields.label, `${path}.label`),
    tone: reader.tone(fields.tone, `${path}.tone`),
    ...reader.rect(fields, path),
  };
}

function readNode(reader: Reader, value: unknown, path: string): DiagramNode {
  const fields = reader.object(value, path, [
    "id",
    "title",
    "subtitle",
    "note",
    ...RECT_FIELDS,
    "stacked",
    "description",
    "footnote",
  ]);
  return {
    id: reader.text(fields.id, `${path}.id`, true),
    title: reader.text(fields.title, `${path}.title`),
    subtitle: reader.text(fields.subtitle, `${path}.subtitle`),
    note: reader.text(fields.note, `${path}.note`),
    ...reader.rect(fields, path),
    ...reader.flag(fields, "stacked", path),
    ...reader.optionalText(fields, "description", path),
    ...reader.optionalText(fields, "footnote", path),
  };
}

function readEdge(reader: Reader, value: unknown, path: string): DiagramEdge {
  const fields = reader.object(value, path, [
    "id",
    "path",
    "tone",
    "dashed",
    "bidirectional",
    "label",
  ]);
  const label = reader.object(fields.label, `${path}.label`, [
    "text",
    "x",
    "y",
    "tone",
  ]);
  const line = reader.text(fields.path, `${path}.path`);
  if (!SVG_PATH.test(line)) {
    reader.fail(`${path}.path`, 'must be an SVG path, like "M0 0 L100 0"');
  }
  return {
    id: reader.text(fields.id, `${path}.id`, true),
    path: line,
    tone: reader.tone(fields.tone, `${path}.tone`),
    ...reader.flag(fields, "dashed", path),
    ...reader.flag(fields, "bidirectional", path),
    label: {
      text: reader.text(label.text, `${path}.label.text`),
      x: reader.number(label.x, `${path}.label.x`),
      y: reader.number(label.y, `${path}.label.y`),
      ...(label.tone === undefined
        ? {}
        : { tone: reader.tone(label.tone, `${path}.label.tone`) }),
    },
  };
}

function readLegendItem(
  reader: Reader,
  value: unknown,
  path: string
): DiagramLegendItem {
  const isStack = (value as Fields | null)?.kind === "stack";
  const fields = reader.object(
    value,
    path,
    isStack ? ["label", "kind"] : ["label", "kind", "tone", "dashed"]
  );
  const label = reader.text(fields.label, `${path}.label`);
  if (isStack) {
    return { kind: "stack", label };
  }
  if (fields.kind !== "line") {
    reader.fail(`${path}.kind`, "must be line or stack");
  }
  return {
    kind: "line",
    label,
    tone: reader.tone(fields.tone, `${path}.tone`),
    ...reader.flag(fields, "dashed", path),
  };
}

/** Checks a value of unknown origin, such as a file or a request */
export function parseDiagram(value: unknown): ParseResult {
  const reader = new Reader();
  const fields = reader.object(value, "", [
    "title",
    "width",
    "height",
    "groups",
    "nodes",
    "edges",
    "legend",
  ]);
  if (reader.errors.length > 0 && Object.keys(fields).length === 0) {
    return { ok: false, errors: reader.errors };
  }
  const diagram: DiagramData = {
    title: reader.text(fields.title, "title", true),
    width: reader.number(fields.width, "width", true),
    height: reader.number(fields.height, "height", true),
    legend: reader.list(fields.legend, "legend", (item, path) =>
      readLegendItem(reader, item, path)
    ),
    groups: reader.list(fields.groups, "groups", (item, path) =>
      readGroup(reader, item, path)
    ),
    nodes: reader.list(fields.nodes, "nodes", (item, path) =>
      readNode(reader, item, path)
    ),
    edges: reader.list(fields.edges, "edges", (item, path) =>
      readEdge(reader, item, path)
    ),
  };
  reader.uniqueIds(diagram.nodes, "nodes");
  reader.uniqueIds(diagram.edges, "edges");
  return reader.errors.length > 0
    ? { ok: false, errors: reader.errors.slice(0, MAX_ERRORS) }
    : { ok: true, diagram };
}

export function parseDiagramText(text: string): ParseResult {
  try {
    return parseDiagram(JSON.parse(text));
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    return { ok: false, errors: [`This is not valid JSON: ${reason}`] };
  }
}

/** For diagrams that ship with an app. Throws when the file is wrong. */
export function readDiagram(value: unknown): DiagramData {
  const result = parseDiagram(value);
  if (!result.ok) {
    throw new Error(`Invalid diagram: ${result.errors.join("; ")}`);
  }
  return result.diagram;
}

export function formatDiagram(diagram: DiagramData): string {
  return `${JSON.stringify(diagram, null, 2)}\n`;
}

export function createDiagram(title: string): DiagramData {
  return {
    title,
    width: 1200,
    height: 600,
    legend: [],
    groups: [],
    nodes: [],
    edges: [],
  };
}
