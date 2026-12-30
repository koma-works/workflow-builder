"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DOCS_SECTIONS, getDocsHref } from "./sections";

export function DocsNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Documentation" className="lg:sticky lg:top-10">
      <ul className="flex flex-wrap gap-1 lg:flex-col">
        {DOCS_SECTIONS.map(({ slug, title, icon: Icon }) => {
          const href = getDocsHref(slug);
          return (
            <li key={href}>
              <Link
                aria-current={pathname === href ? "page" : undefined}
                className="flex items-center gap-2 rounded-md px-3 py-1.5 text-muted-foreground text-sm outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-primary"
                href={href}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
