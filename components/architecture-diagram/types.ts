export type DiagramTone = "neutral" | "blue" | "amber" | "green" | "purple";

/** A dashed frame around related nodes */
export type DiagramGroup = {
  label: string;
  tone: DiagramTone;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** A box the user can select */
export type DiagramNode = {
  id: string;
  title: string;
  subtitle: string;
  /** Third, smaller line in the box */
  note: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Draws a stack of boxes, for something that runs many times in parallel */
  stacked?: boolean;
  /** Shown below the diagram while the node is selected */
  description?: string;
  /** Short remark next to the description */
  footnote?: string;
};

/** An arrow. The path uses the same coordinates as the nodes. */
export type DiagramEdge = {
  id: string;
  path: string;
  tone: DiagramTone;
  dashed?: boolean;
  /** Adds an arrowhead at the start too */
  bidirectional?: boolean;
  label: { text: string; x: number; y: number; tone?: DiagramTone };
};

export type DiagramLegendItem =
  | { label: string; kind: "line"; tone: DiagramTone; dashed?: boolean }
  | { label: string; kind: "stack" };

export type ArchitectureDiagramData = {
  /** Read out by screen readers as the name of the diagram */
  title: string;
  width: number;
  height: number;
  groups: DiagramGroup[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  legend: DiagramLegendItem[];
};
