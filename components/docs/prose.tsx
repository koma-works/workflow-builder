import Link from "next/link";
import type { ReactNode } from "react";
import { DOCS_SECTIONS, type DocsSlug, getDocsHref } from "./sections";

/** The building blocks of a documentation page */

export function DocsPage({
  slug,
  children,
}: {
  slug: DocsSlug;
  children: ReactNode;
}) {
  const index = DOCS_SECTIONS.findIndex((section) => section.slug === slug);
  const { title, description, icon: Icon } = DOCS_SECTIONS[index];
  const next = DOCS_SECTIONS[index + 1];

  return (
    <article className="min-w-fit">
      <h1 className="display flex items-center gap-3 text-4xl">
        <Icon aria-hidden="true" className="size-8 shrink-0 text-primary" />
        {title}
      </h1>
      <p className="mt-2 text-muted-foreground">{description}</p>
      {children}
      {next && (
        <p className="mt-12 border-t pt-6 text-sm">
          Next: <DocsLink to={next.slug}>{next.title}</DocsLink>
        </p>
      )}
    </article>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-10 max-w-3xl space-y-4 leading-relaxed">
      <h2 className="font-semibold text-lg">{title}</h2>
      {children}
    </section>
  );
}

export function Bullets({ children }: { children: ReactNode }) {
  return (
    <ul className="list-disc space-y-2 pl-5 marker:text-muted-foreground">
      {children}
    </ul>
  );
}

export function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="list-decimal space-y-2 pl-5 marker:text-muted-foreground">
      {children}
    </ol>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border bg-muted/50 px-4 py-3 text-sm">
      {children}
    </div>
  );
}

export function Code({ children }: { children: ReactNode }) {
  return (
    <code className="break-words rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
      {children}
    </code>
  );
}

export function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-lg border bg-muted p-4 font-mono text-xs leading-relaxed">
      {children}
    </pre>
  );
}

const LINK_CLASS = "text-link underline-offset-4 hover:underline";

export function DocsLink({
  to,
  children,
}: {
  to: DocsSlug;
  children: ReactNode;
}) {
  return (
    <Link className={LINK_CLASS} href={getDocsHref(to)}>
      {children}
    </Link>
  );
}

export function AppLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link className={LINK_CLASS} href={href}>
      {children}
    </Link>
  );
}

/** The first cell of each row is its heading */
export function DocsTable({
  head,
  rows,
}: {
  head: string[];
  rows: { id: string; cells: ReactNode[] }[];
}) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead className="border-b bg-muted/50">
          <tr>
            {head.map((label) => (
              <th className="px-4 py-2 font-medium" key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map(({ id, cells: [first, ...rest] }) => (
            <tr className="align-top" key={id}>
              <th className="px-4 py-2 font-medium" scope="row">
                {first}
              </th>
              {rest.map((cell, index) => (
                <td className="px-4 py-2" key={head[index + 1]}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
