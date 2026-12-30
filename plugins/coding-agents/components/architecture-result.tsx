"use client";

import { parseDiagram } from "@komaworks/diagram-editor/format";
import dynamic from "next/dynamic";
import type { ResultComponentProps } from "@/plugins/registry";

// The plugin registry is on every page, and the diagram editor is large
const DiagramDialog = dynamic(() =>
  import("@/components/diagrams/diagram-dialog").then(
    (module) => module.DiagramDialog
  )
);

type ArchitectureData = { diagram: unknown; summary?: string };

function isArchitectureData(output: unknown): output is ArchitectureData {
  return typeof output === "object" && output !== null && "diagram" in output;
}

/** What the agent said about the architecture, with a button to see it drawn */
export function ArchitectureResult({ output }: ResultComponentProps) {
  const result = isArchitectureData(output)
    ? parseDiagram(output.diagram)
    : undefined;
  if (!(isArchitectureData(output) && result?.ok)) {
    // A failed run has no diagram, only a message
    return <p className="text-muted-foreground text-xs">Nothing was drawn.</p>;
  }
  return (
    <div className="space-y-3">
      <p className="text-sm">{output.summary}</p>
      <DiagramDialog diagram={result.diagram} label="View diagram" />
    </div>
  );
}
