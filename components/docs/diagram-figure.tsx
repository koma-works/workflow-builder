"use client";

import { ArchitectureDiagram } from "@/components/architecture-diagram/architecture-diagram";
import { DiagramDialog } from "@/components/architecture-diagram/diagram-dialog";
import type { ArchitectureDiagramData } from "@/components/architecture-diagram/types";

/** A diagram inside a page, with a button that opens it larger */
export function DiagramFigure({
  diagram,
}: {
  diagram: ArchitectureDiagramData;
}) {
  return (
    <figure className="my-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <figcaption className="text-muted-foreground text-sm">
          Select a box to read what it does. Drag the chart sideways to see all
          of it.
        </figcaption>
        <DiagramDialog diagram={diagram} label="Full screen" />
      </div>
      <ArchitectureDiagram
        className="max-h-none max-w-none shadow-none"
        diagram={diagram}
      />
    </figure>
  );
}
