"use client";

import { type DiagramData, DiagramViewer } from "@komaworks/diagram-editor";
import { DiagramDialog } from "@/components/diagrams/diagram-dialog";

/** A diagram inside a page, with a button that opens it larger */
export function DiagramFigure({ diagram }: { diagram: DiagramData }) {
  return (
    <figure className="my-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <figcaption className="text-muted-foreground text-sm">
          Select a box to read what it does. Drag the chart sideways to see all
          of it.
        </figcaption>
        <DiagramDialog diagram={diagram} label="Full screen" />
      </div>
      <DiagramViewer diagram={diagram} />
    </figure>
  );
}
