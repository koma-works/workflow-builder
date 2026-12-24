/**
 * Code template for Data Mapper action step
 * This is a string template used for code generation - keep as string export
 *
 * Same logic as lib/steps/data-mapper.ts. Change both together.
 * The download route reads this file as raw text, so the template must not
 * contain backslashes, backticks or template expressions.
 */
export default `export async function dataMapperStep(input: {
  mapperList: unknown;
  mapperOutput?: string;
  mapperTemplate?: string;
  mapperFields?: string;
  mapperEmptyText?: string;
}) {
  "use step";

  type Placeholder = { path: string; fallback?: string };

  const newline = String.fromCharCode(10);
  const fail = (message: string) => ({
    success: false as const,
    error: { message },
  });

  const isBlank = (value: unknown) =>
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0);

  // {{item.field}}, {{item.field || fallback}}, {{item}} or {{index}}
  const parsePlaceholder = (expression: string): Placeholder | null => {
    const [rawPath, ...rest] = expression.split("||");
    const path = rawPath.trim();
    if (!(path === "index" || path === "item" || path.startsWith("item."))) {
      return null;
    }
    return {
      path,
      fallback: rest.length > 0 ? rest.join("||").trim() : undefined,
    };
  };

  const readPath = (path: string, item: unknown, index: number): unknown => {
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
        !Object.prototype.hasOwnProperty.call(current, key)
      ) {
        return undefined;
      }
      current = (current as Record<string, unknown>)[key];
    }
    return current;
  };

  const toText = (value: unknown): string => {
    if (value === undefined || value === null) {
      return "";
    }
    if (Array.isArray(value) && value.every((v) => typeof v !== "object")) {
      return value.join(", ");
    }
    return typeof value === "object"
      ? JSON.stringify(value)
      : String(value).trim();
  };

  // Read the list. A single object counts as a list with one item.
  let source: unknown = input.mapperList;
  if (typeof source === "string") {
    if (source.trim() === "") {
      return fail("The list is empty text. Check that the earlier step ran and that the field exists.");
    }
    try {
      source = JSON.parse(source);
    } catch {
      return fail("The list is not valid JSON.");
    }
  }
  if (
    typeof source === "object" &&
    source !== null &&
    "success" in source &&
    "data" in source
  ) {
    source = source.data;
  }
  if (typeof source !== "object" || source === null) {
    return fail("The input is a single value, not a list.");
  }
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
    template.replace(/[{][{]([^{}]+)[}][}]/g, (match, expression: string) => {
      const placeholder = parsePlaceholder(expression);
      if (!placeholder) {
        used.add(match);
        return match;
      }
      return toText(readValue(placeholder, item, index));
    });

  // A field that is only a placeholder keeps its type (number, list, object)
  const fillField = (value: string, item: unknown, index: number): unknown => {
    const single = /^[{][{]([^{}]+)[}][}]$/.exec(value);
    const placeholder = single ? parsePlaceholder(single[1]) : null;
    return placeholder
      ? (readValue(placeholder, item, index) ?? null)
      : fillText(value, item, index);
  };

  let text: string | undefined;
  let mapped: Record<string, unknown>[] | undefined;
  if (input.mapperOutput === "list") {
    const pairs: [string, string][] = [];
    for (const line of (input.mapperFields ?? "").split(newline)) {
      if (line.trim() === "") {
        continue;
      }
      const colon = line.indexOf(":");
      const name = line.slice(0, colon).trim();
      if (colon === -1 || name === "") {
        return fail('Write each field as "name: value". This line has no name: ' + line.trim());
      }
      pairs.push([name, line.slice(colon + 1).trim()]);
    }
    if (pairs.length === 0) {
      return fail("Add at least one field.");
    }
    mapped = items.map((item, index) =>
      Object.fromEntries(
        pairs.map(([name, value]) => [name, fillField(value, item, index)])
      )
    );
  } else {
    const template = input.mapperTemplate ?? "";
    if (template.trim() === "") {
      return fail("Add a template for each item.");
    }
    const lines = items.map((item, index) => fillText(template, item, index));
    text = lines.length > 0 ? lines.join(newline) : (input.mapperEmptyText ?? "");
  }

  // Picking a whole step or response instead of the list inside it
  if (!Array.isArray(source) && used.size > 0 && filled.size === 0) {
    const lists = Object.entries(source)
      .filter(([, value]) => Array.isArray(value))
      .map(([key]) => key);
    if (lists.length > 0) {
      return fail("The input is an object, not a list. Pick a list inside it: " + lists.join(", ") + ".");
    }
  }

  return {
    success: true as const,
    data: {
      ...(mapped ? { items: mapped } : { text }),
      count: items.length,
      emptyFields: [...used].filter((path) => !filled.has(path)),
    },
  };
}`;
