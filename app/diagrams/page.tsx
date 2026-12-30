import type { Metadata } from "next";
import { DiagramList } from "@/components/diagrams/diagram-list";
import { ProjectsShell } from "@/components/projects/projects-shell";

export const metadata: Metadata = { title: "Diagrams" };

export default function Page() {
  return (
    <ProjectsShell section="diagrams">
      <DiagramList />
    </ProjectsShell>
  );
}
