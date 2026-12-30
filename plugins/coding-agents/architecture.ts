import {
  DIAGRAM_TONES,
  type DiagramData,
  parseDiagram,
} from "@komaworks/diagram-editor/format";
import {
  type DiagramOutline,
  layoutDiagram,
} from "@komaworks/diagram-editor/layout";

/**
 * What an agent writes about the architecture of a repository. It only says
 * what there is and what is connected, because models are bad at coordinates.
 */

const text = { type: "string" };
const flag = { type: "boolean" };
const tone = { type: "string", enum: DIAGRAM_TONES };

function object(properties: Record<string, unknown>, optional: string[] = []) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties).filter((key) => !optional.includes(key)),
    additionalProperties: false,
  };
}

const list = (items: unknown) => ({ type: "array", items });

export const ARCHITECTURE_SCHEMA = object({
  summary: text,
  groups: list(
    object({
      label: text,
      tone,
      nodes: list(
        object(
          {
            id: text,
            title: text,
            subtitle: text,
            note: text,
            description: text,
            footnote: text,
            stacked: flag,
          },
          ["footnote", "stacked"]
        )
      ),
    })
  ),
  connections: list(
    object(
      {
        from: text,
        to: text,
        label: text,
        tone,
        dashed: flag,
        bidirectional: flag,
      },
      ["dashed", "bidirectional"]
    )
  ),
  legend: list(object({ label: text, tone, dashed: flag }, ["dashed"])),
});

type Architecture = Omit<DiagramOutline, "title" | "legend"> & {
  summary: string;
  legend: { label: string; tone: DiagramOutline["groups"][number]["tone"] }[];
};

const MAX_LABEL = 24;

/** Draws what the agent wrote. Throws when it can't be drawn. */
export function drawArchitecture(answer: unknown): {
  summary: string;
  diagram: DiagramData;
} {
  const { summary, groups, connections, legend } = answer as Architecture;
  const isStacked = groups.some(({ nodes }) =>
    nodes.some(({ stacked }) => stacked)
  );
  const diagram = layoutDiagram({
    // The action replaces it with the name of the repository
    title: "Architecture",
    groups,
    connections: connections.map((connection) => ({
      ...connection,
      label: connection.label.slice(0, MAX_LABEL),
    })),
    legend: [
      ...legend.map((item) => ({ ...item, kind: "line" as const })),
      ...(isStacked
        ? [{ kind: "stack" as const, label: "Several at once" }]
        : []),
    ],
  });
  const result = parseDiagram(diagram);
  if (!result.ok) {
    throw new Error(result.errors.slice(0, 3).join(". "));
  }
  if (result.diagram.nodes.length === 0) {
    throw new Error("The agent found nothing to draw");
  }
  return { summary: summary.trim(), diagram: result.diagram };
}
