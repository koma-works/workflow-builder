import type { ReactNode } from "react";
import { DocsNav } from "@/components/docs/docs-nav";
import { ProjectsShell } from "@/components/projects/projects-shell";

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <ProjectsShell section="docs">
      <div className="grid gap-8 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-12 min-w-fit">
        <DocsNav />
        {children}
      </div>
    </ProjectsShell>
  );
}
