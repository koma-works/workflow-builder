/**
 * Executable step function for Data Mapper action
 *
 * Goes through a list and maps each item to a line of text or a new object.
 * Exported workflows use lib/codegen-templates/data-mapper.ts, which holds the
 * same logic. Change both together.
 */
import "server-only";

import { type StepInput, withStepLogging } from "./step-handler";

type DataMapperResult =
  | {
      success: true;
      data: {
        /** The mapped items joined into one text (output "text") */
        text?: string;
        /** The mapped items (output "list") */
        items?: Record<string, unknown>[];
        count: number;
        /** Placeholders that had no value in any item, often a typo */
        emptyFields: string[];
      };
    }
  | { success: false; error: { message: string } };

export type DataMapperInput = StepInput & {
  /** The list, as JSON text or as a value */
  mapperList: unknown;
  mapperOutput?: string;
  mapperTemplate?: string;
  mapperFields?: string;
  mapperEmptyText?: string;
};

type Placeholder = { path: string; fallback?: string };

type MappedOutput = { text: string } | { items: Record<string, unknown>[] };

// {{item.field}}, {{item.field || fallback}}, {{item}} or {{index}}
const PLACEHOLDER_PATTERN = /[{][{]([^{}]+)[}][}]/g;
const SINGLE_PLACEHOLDER_PATTERN = /^[{][{]([^{}]+)[}][}]$/;

function fail(message: string): DataMapperResult {
  return { success: false, error: { message } };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBlank(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  );
}

function parsePlaceholder(expression: string): Placeholder | null {
  const [rawPath, ...rest] = expression.split("||");
  const path = rawPath.trim();
  if (!(path === "index" || path === "item" || path.startsWith("item."))) {
    return null;
  }
  return {
    path,
    fallback: rest.length > 0 ? rest.join("||").trim() : undefined,
  };
}

function readPath(path: string, item: unknown, index: number): unknown {
  if (path === "index") {
    return index + 1;
  }
  let current = item;
  // Accept both labels.0 and labels[0]
  const keys = path.split("[").join(".").split("]").join("").split(".");
  for (const key of keys.slice(1)) {
    if (
      typeof current !== "object" ||
      current === null ||
      !Object.hasOwn(current, key)
    ) {
      return;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function toText(value: unknown): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (Array.isArray(value) && value.every((v) => typeof v !== "object")) {
    return value.join(", ");
  }
  return typeof value === "object"
    ? JSON.stringify(value)
    : String(value).trim();
}

/** Turns "name: value" lines into pairs, or returns the first invalid line */
function parseFields(
  fields: string
): { pairs: [string, string][] } | { invalidLine: string } {
  const pairs: [string, string][] = [];
  for (const line of fields.split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    const colon = line.indexOf(":");
    const name = line.slice(0, colon).trim();
    if (colon === -1 || name === "") {
      return { invalidLine: line.trim() };
    }
    pairs.push([name, line.slice(colon + 1).trim()]);
  }
  return { pairs };
}

/** Reads the list. A single object counts as a list with one item. */
function readList(list: unknown): { source: unknown } | { message: string } {
  let source = list;
  if (typeof source === "string") {
    const trimmed = source.trim();
    if (trimmed === "") {
      return {
        message:
          "The list is empty text. Check that the earlier step ran and that the field exists.",
      };
    }
    if (trimmed.startsWith("{{@")) {
      return {
        message:
          "The step that provides the list has not finished. Connect the steps in a row so it runs first.",
      };
    }
    try {
      source = JSON.parse(trimmed);
    } catch {
      return { message: "The list is not valid JSON." };
    }
  }
  // A reference to a whole step instead of one of its fields
  if (isObject(source) && "success" in source && "data" in source) {
    source = source.data;
  }
  if (typeof source !== "object" || source === null) {
    return { message: "The input is a single value, not a list." };
  }
  return { source };
}

/** Names of the lists inside an object */
function findLists(source: unknown): string[] {
  return isObject(source)
    ? Object.keys(source).filter((key) => Array.isArray(source[key]))
    : [];
}

function mapData(input: DataMapperInput): DataMapperResult {
  const read = readList(input.mapperList);
  if ("message" in read) {
    return fail(read.message);
  }
  const { source } = read;
  const items: unknown[] = Array.isArray(source) ? source : [source];

  const used = new Set<string>();
  const filled = new Set<string>();

  const readValue = (
    placeholder: Placeholder,
    item: unknown,
    index: number
  ): unknown => {
    const value = readPath(placeholder.path, item, index);
    if (placeholder.path === "index") {
      return value;
    }
    used.add(placeholder.path);
    if (isBlank(value)) {
      return placeholder.fallback ?? value;
    }
    filled.add(placeholder.path);
    return value;
  };

  const fillText = (template: string, item: unknown, index: number): string =>
    template.replace(PLACEHOLDER_PATTERN, (match, expression: string) => {
      const placeholder = parsePlaceholder(expression);
      if (!placeholder) {
        // Not ours, so leave it visible and report it
        used.add(match);
        return match;
      }
      return toText(readValue(placeholder, item, index));
    });

  // A field that is only a placeholder keeps its type (number, list, object)
  const fillField = (value: string, item: unknown, index: number): unknown => {
    const single = SINGLE_PLACEHOLDER_PATTERN.exec(value);
    const placeholder = single ? parsePlaceholder(single[1]) : null;
    return placeholder
      ? (readValue(placeholder, item, index) ?? null)
      : fillText(value, item, index);
  };

  const mapToList = (): MappedOutput | { message: string } => {
    const parsed = parseFields(input.mapperFields ?? "");
    if ("invalidLine" in parsed) {
      return {
        message: `Write each field as "name: value". This line has no name: ${parsed.invalidLine}`,
      };
    }
    if (parsed.pairs.length === 0) {
      return { message: "Add at least one field." };
    }
    return {
      items: items.map((item, index) =>
        Object.fromEntries(
          parsed.pairs.map(([name, value]) => [
            name,
            fillField(value, item, index),
          ])
        )
      ),
    };
  };

  const mapToText = (): MappedOutput | { message: string } => {
    const template = input.mapperTemplate ?? "";
    if (template.trim() === "") {
      return { message: "Add a template for each item." };
    }
    const lines = items.map((item, index) => fillText(template, item, index));
    return {
      text: lines.length > 0 ? lines.join("\n") : (input.mapperEmptyText ?? ""),
    };
  };

  const output = input.mapperOutput === "list" ? mapToList() : mapToText();
  if ("message" in output) {
    return fail(output.message);
  }

  // Picking a whole step or response instead of the list inside it
  const lists = findLists(source);
  if (used.size > 0 && filled.size === 0 && lists.length > 0) {
    return fail(
      `The input is an object, not a list. Pick a list inside it: ${lists.join(", ")}.`
    );
  }

  return {
    success: true,
    data: {
      ...output,
      count: items.length,
      emptyFields: [...used].filter((path) => !filled.has(path)),
    },
  };
}

// biome-ignore lint/suspicious/useAwait: workflow "use step" requires async
export async function dataMapperStep(
  input: DataMapperInput
): Promise<DataMapperResult> {
  "use step";
  return withStepLogging(input, () => Promise.resolve(mapData(input)));
}
dataMapperStep.maxRetries = 0;
