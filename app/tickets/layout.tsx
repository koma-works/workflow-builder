import type { ReactNode } from "react";
import { ProjectsShell } from "@/components/projects/projects-shell";

export default function TicketsLayout({ children }: { children: ReactNode }) {
  return <ProjectsShell section="tickets">{children}</ProjectsShell>;
}
