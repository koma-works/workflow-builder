import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export default function ProjectLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Link
        className="mb-4 inline-flex items-center gap-2 text-muted-foreground text-sm hover:text-foreground"
        href="/projects"
      >
        <ArrowLeft className="size-4" />
        All projects
      </Link>
      {children}
    </>
  );
}
