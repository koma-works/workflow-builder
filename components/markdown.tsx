import { Fragment, type ReactNode } from "react";
import {
  type MarkdownBlock,
  type MarkdownInline,
  parseInline,
  parseMarkdown,
} from "@/lib/markdown";
import { cn } from "@/lib/utils";

type HeadingTag = "h3" | "h4" | "h5" | "h6";

const HEADING_CLASS: Record<HeadingTag, string> = {
  h3: "mt-8 font-semibold text-xl",
  h4: "mt-8 font-semibold text-lg",
  h5: "mt-6 font-semibold",
  h6: "mt-6 font-medium text-muted-foreground",
};

/** Keys by position, which is fine because the text never changes in place */
function renderAll<T>(items: T[], render: (item: T) => ReactNode): ReactNode {
  return items.map((item, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the items have nothing else
    <Fragment key={index}>{render(item)}</Fragment>
  ));
}

function renderInline(part: MarkdownInline): ReactNode {
  switch (part.type) {
    case "code":
      return (
        <code className="break-words rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
          {part.text}
        </code>
      );
    case "link":
      return part.href === null ? (
        renderAll(part.children, renderInline)
      ) : (
        <a
          className="break-words text-link underline-offset-4 hover:underline"
          href={part.href}
          rel="noopener noreferrer"
          target="_blank"
        >
          {renderAll(part.children, renderInline)}
        </a>
      );
    case "bold":
      return <strong>{renderAll(part.children, renderInline)}</strong>;
    case "italic":
      return <em>{renderAll(part.children, renderInline)}</em>;
    default:
      return part.text;
  }
}

function renderText(text: string): ReactNode {
  return renderAll(parseInline(text), renderInline);
}

function Heading({ level, text }: { level: number; text: string }) {
  // The title of the page or sheet around it is a level 2 heading
  const Tag = `h${Math.min(level + 2, 6)}` as HeadingTag;
  return (
    <Tag className={cn(HEADING_CLASS[Tag], "first:mt-0")}>
      {renderText(text)}
    </Tag>
  );
}

function List({ start, items }: { start: number | null; items: ReactNode }) {
  const className = "space-y-1 pl-6 marker:text-muted-foreground";
  return start === null ? (
    <ul className={cn(className, "list-disc")}>{items}</ul>
  ) : (
    <ol className={cn(className, "list-decimal")} start={start}>
      {items}
    </ol>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left">
        <thead className="border-b bg-muted/50">
          <tr>
            {renderAll(head, (cell) => (
              <th className="px-3 py-2 font-medium" scope="col">
                {renderText(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {renderAll(rows, (row) => (
            <tr className="align-top">
              {renderAll(row, (cell) => (
                <td className="px-3 py-2">{renderText(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function renderItem(blocks: MarkdownBlock[]): ReactNode {
  return (
    <li>
      <div className="space-y-1">{renderAll(blocks, renderBlock)}</div>
    </li>
  );
}

function renderBlock(block: MarkdownBlock): ReactNode {
  switch (block.type) {
    case "heading":
      return <Heading key={block.key ?? block.text} level={block.level} text={block.text} />;
    case "code":
      return (
        <pre key={block.key ?? block.text} className="overflow-x-auto rounded-lg border bg-muted p-4 font-mono text-xs leading-relaxed">
          {block.text}
        </pre>
      );
    case "list":
      return (
        <List key={block.key ?? Math.random().toString(36).substring(2, 15)} items={renderAll(block.items, renderItem)} start={block.start} />
      );
    case "table":
      return <Table key={block.key ?? block.head.join(",")} head={block.head} rows={block.rows} />;
    case "quote":
      return (
        <blockquote key={block.key ?? block.blocks.map(b => b.type).join(",")} className="space-y-3 border-l-2 pl-4 text-muted-foreground">
          {renderAll(block.blocks, renderBlock)}
        </blockquote>
      );
    case "rule":
      return <hr key={block.key ?? "rule"} />;
    default:
      return <p key={block.key ?? block.text} >{renderText(block.text)}</p>;
  }
}

/** Shows Markdown that an agent wrote. It can't add HTML to the page. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-3 break-words text-sm leading-relaxed">
      {renderAll(parseMarkdown(children), renderBlock)}
    </div>
  );
}
