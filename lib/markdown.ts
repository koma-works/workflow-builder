/**
 * Reads the Markdown that agents write into blocks: headings, paragraphs,
 * lists, tables, quotes and code. HTML is not supported and stays text.
 */

export type MarkdownBlock =(
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "code"; text: string }
  | { type: "list"; start: number | null; items: MarkdownBlock[][] }
  | { type: "table"; head: string[]; rows: string[][] }
  | { type: "quote"; blocks: MarkdownBlock[] }
  | { type: "rule" }) & {key?: string};

/** A block, and the number of lines it takes up */
type Parsed = { block: MarkdownBlock; length: number };

const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}> ?/;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+)(?=\S)/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const CELL_BORDER = /(?<!\\)\|/;
const INDENT = /^\s*/;

function getIndent(line: string): number {
  return line.match(INDENT)?.[0].length ?? 0;
}

function parseHeading(lines: string[]): Parsed | undefined {
  const match = lines[0].match(HEADING);
  return match
    ? {
        block: { type: "heading", level: match[1].length, text: match[2] },
        length: 1,
      }
    : undefined;
}

function parseCode(lines: string[]): Parsed | undefined {
  const fence = lines[0].match(FENCE)?.[1];
  if (!fence) {
    return;
  }
  const end = lines.findIndex(
    (line, index) =>
      index > 0 &&
      line.trim().startsWith(fence) &&
      line.trim().replaceAll(fence[0], "") === ""
  );
  const indent = getIndent(lines[0]);
  const code = lines
    .slice(1, end === -1 ? undefined : end)
    .map((line) => line.slice(Math.min(indent, getIndent(line))));
  return {
    block: { type: "code", text: code.join("\n") },
    length: end === -1 ? lines.length : end + 1,
  };
}

function parseRule(lines: string[]): Parsed | undefined {
  return RULE.test(lines[0])
    ? { block: { type: "rule" }, length: 1 }
    : undefined;
}

function parseQuote(lines: string[]): Parsed | undefined {
  const end = lines.findIndex((line) => !QUOTE.test(line));
  const quoted = lines.slice(0, end === -1 ? undefined : end);
  if (quoted.length === 0) {
    return;
  }
  const inner = quoted.map((line) => line.replace(QUOTE, ""));
  return {
    block: { type: "quote", blocks: parseLines(inner) },
    length: quoted.length,
  };
}

function parseCells(line: string): string[] {
  const cells = line
    .trim()
    .split(CELL_BORDER)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));
  // The outer borders are optional
  if (cells[0] === "") {
    cells.shift();
  }
  if (cells.at(-1) === "") {
    cells.pop();
  }
  return cells;
}

function parseTable(lines: string[]): Parsed | undefined {
  const [first, divider = ""] = lines;
  if (!(CELL_BORDER.test(first) && TABLE_DIVIDER.test(divider))) {
    return;
  }
  const head = parseCells(first);
  if (parseCells(divider).length !== head.length) {
    return;
  }
  const end = lines.findIndex(
    (line, index) => index > 1 && !CELL_BORDER.test(line)
  );
  const rows = lines
    .slice(2, end === -1 ? undefined : end)
    .map(parseCells)
    .map((cells) => head.map((_, index) => cells[index] ?? ""));
  return {
    block: { type: "table", head, rows },
    length: rows.length + 2,
  };
}

/** Whether a line is still part of the list item before it */
function continuesItem(
  line: string,
  previous: string,
  itemIndent: number
): boolean {
  if (line.trim() === "" || getIndent(line) >= itemIndent + 2) {
    return true;
  }
  // A long item can go on in the next line without an indent
  return previous.trim() !== "" && !startsBlock([line]);
}

function parseList(lines: string[]): Parsed | undefined {
  const first = lines[0].match(LIST_ITEM);
  if (!first) {
    return;
  }
  const listIndent = first[1].length;
  const isOrdered = (marker: string) => marker.length > 1;
  const items: string[][] = [];
  let contentIndent = 0;
  let length = 0;

  for (const line of lines) {
    const match = line.match(LIST_ITEM);
    const isItem =
      match &&
      match[1].length < listIndent + 2 &&
      isOrdered(match[2]) === isOrdered(first[2]) &&
      !RULE.test(line);
    if (isItem) {
      contentIndent = match[0].length;
      items.push([line.slice(contentIndent)]);
    } else if (continuesItem(line, lines[length - 1], listIndent)) {
      items.at(-1)?.push(line.slice(Math.min(contentIndent, getIndent(line))));
    } else {
      break;
    }
    length += 1;
  }
  return {
    block: {
      type: "list",
      start: isOrdered(first[2]) ? Number.parseInt(first[2], 10) : null,
      items: items.map(parseLines),
    },
    length,
  };
}

/** The first one that recognizes the line decides, so a rule is not a list */
const PARSERS = [
  parseHeading,
  parseCode,
  parseRule,
  parseQuote,
  parseList,
  parseTable,
];

function startsBlock(lines: string[]): boolean {
  return (
    HEADING.test(lines[0]) ||
    FENCE.test(lines[0]) ||
    RULE.test(lines[0]) ||
    QUOTE.test(lines[0]) ||
    LIST_ITEM.test(lines[0]) ||
    parseTable(lines.slice(0, 2)) !== undefined
  );
}

function parseParagraph(lines: string[]): Parsed {
  const end = lines.findIndex(
    (line, index) =>
      index > 0 &&
      (line.trim() === "" || startsBlock(lines.slice(index, index + 2)))
  );
  const text = lines.slice(0, end === -1 ? undefined : end);
  return {
    block: {
      type: "paragraph",
      text: text.map((line) => line.trim()).join("\n"),
    },
    length: text.length,
  };
}

function parseLines(lines: string[]): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let rest = lines;
  while (rest.length > 0) {
    if (rest[0].trim() === "") {
      rest = rest.slice(1);
      continue;
    }
    let parsed: Parsed | undefined;
    for (const parse of PARSERS) {
      parsed ??= parse(rest);
    }
    const { block, length } = parsed ?? parseParagraph(rest);
    blocks.push(block);
    rest = rest.slice(length);
  }
  return blocks;
}

export function parseMarkdown(text: string): MarkdownBlock[] {
  return parseLines(text.replaceAll("\r\n", "\n").split("\n"));
}

export type MarkdownInline =
  | { type: "text" | "code"; text: string }
  | { type: "bold" | "italic"; children: MarkdownInline[] }
  | { type: "link"; href: string | null; children: MarkdownInline[] };

const WEB_LINK = /^https?:\/\//i;

// Strings, because the compile target doesn't allow named groups in literals.
// \x60 is a backtick.
const INLINE = new RegExp(
  [
    String.raw`(?<ticks>\x60+)(?<code>[^\x60]|[^\x60].*?[^\x60])\k<ticks>(?!\x60)`,
    String.raw`\\(?<escaped>[\\\x60*_{}[\]()#+\-.!|<>~])`,
    String.raw`\[(?<label>[^\]]+)\]\((?<href>[^\s)]+)\)`,
    String.raw`(?<url>https?://[^\s<>()\x60*]*[^\s<>()\x60*.,:;!?'"])`,
    String.raw`\*\*(?<bold>\S|\S.*?\S)\*\*`,
    String.raw`(?<![\w*])(?<mark>[*_])(?<italic>[^\s*_]|[^\s*_].*?[^\s*_])\k<mark>(?![\w*])`,
  ].join("|"),
  "gs"
);

function toInline({
  code,
  escaped,
  label,
  href,
  url,
  bold,
  italic,
}: Record<string, string | undefined>): MarkdownInline {
  if (code !== undefined) {
    return { type: "code", text: code };
  }
  if (label && href) {
    // A path in the repository leads nowhere in this app
    return {
      type: "link",
      href: WEB_LINK.test(href) ? href : null,
      children: parseInline(label),
    };
  }
  if (url) {
    return { type: "link", href: url, children: [{ type: "text", text: url }] };
  }
  if (bold) {
    return { type: "bold", children: parseInline(bold) };
  }
  if (italic) {
    return { type: "italic", children: parseInline(italic) };
  }
  return { type: "text", text: escaped ?? "" };
}

/** Reads the text of a block: code, links, bold and italic */
export function parseInline(text: string): MarkdownInline[] {
  const parts: MarkdownInline[] = [];
  let end = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > end) {
      parts.push({ type: "text", text: text.slice(end, match.index) });
    }
    parts.push(toInline(match.groups ?? {}));
    end = match.index + match[0].length;
  }
  if (end < text.length) {
    parts.push({ type: "text", text: text.slice(end) });
  }
  return parts;
}
