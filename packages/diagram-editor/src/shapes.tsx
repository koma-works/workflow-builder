import type {
  DiagramEdge,
  DiagramGroup,
  DiagramLegendItem,
  DiagramNode,
  DiagramTone,
} from "./format";
import { DIAGRAM_TONES } from "./format";

/**
 * The parts of a diagram, drawn the same in the viewer and in the editor.
 * Shapes use currentColor, so the tone class of the parent colors them.
 */

export const getToneClass = (tone: DiagramTone) => `dgm-tone-${tone}`;

export const getMarkerId = (prefix: string, tone: DiagramTone) =>
  `${prefix}-${tone}`;

export function ArrowMarkers({ prefix }: { prefix: string }) {
  return (
    <defs>
      {DIAGRAM_TONES.map((tone) => (
        <marker
          className={getToneClass(tone)}
          id={getMarkerId(prefix, tone)}
          key={tone}
          markerHeight={6}
          markerWidth={6}
          orient="auto-start-reverse"
          refX={9}
          refY={5}
          viewBox="0 0 10 10"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
        </marker>
      ))}
    </defs>
  );
}

export function GroupShape({ group }: { group: DiagramGroup }) {
  const isNeutral = group.tone === "neutral";
  return (
    <g className={getToneClass(group.tone)}>
      <rect
        className={isNeutral ? "dgm-group-neutral" : "dgm-group-tinted"}
        height={group.height}
        rx={2}
        stroke="currentColor"
        strokeDasharray="4 3"
        strokeOpacity={0.5}
        width={group.width}
        x={group.x}
        y={group.y}
      />
      <text className="dgm-group-label" x={group.x + 12} y={group.y + 18}>
        {group.label}
      </text>
    </g>
  );
}

export function EdgeShape({
  edge,
  markerPrefix,
}: {
  edge: DiagramEdge;
  markerPrefix: string;
}) {
  const marker = `url(#${getMarkerId(markerPrefix, edge.tone)})`;
  return (
    <path
      className={getToneClass(edge.tone)}
      d={edge.path}
      fill="none"
      markerEnd={marker}
      markerStart={edge.bidirectional ? marker : undefined}
      stroke="currentColor"
      strokeDasharray={edge.dashed ? "4 3" : undefined}
      strokeWidth={1.6}
    />
  );
}

export function EdgeLabel({ label }: { label: DiagramEdge["label"] }) {
  return (
    <text
      className={`dgm-edge-label ${getToneClass(label.tone ?? "neutral")}`}
      x={label.x}
      y={label.y}
    >
      {label.text}
    </text>
  );
}

export function NodeShape({
  node,
  isSelected,
}: {
  node: DiagramNode;
  isSelected: boolean;
}) {
  const { x, y, width, height } = node;
  return (
    <>
      {node.stacked &&
        [8, 4].map((offset) => (
          <rect
            className="dgm-node-behind"
            height={height}
            key={offset}
            rx={2}
            width={width}
            x={x + offset}
            y={y + offset}
          />
        ))}
      <rect
        className="dgm-node-focus"
        height={height + 6}
        rx={4}
        width={width + 6}
        x={x - 3}
        y={y - 3}
      />
      <rect
        className="dgm-node-box"
        data-selected={isSelected || undefined}
        height={height}
        rx={2}
        width={width}
        x={x}
        y={y}
      />
      <text className="dgm-node-title" x={x + 13} y={y + 24}>
        {node.title}
      </text>
      <text className="dgm-node-subtitle" x={x + 13} y={y + 42}>
        {node.subtitle}
      </text>
      <text className="dgm-node-note" x={x + 13} y={y + 58}>
        {node.note}
      </text>
    </>
  );
}

export function LegendSample({ item }: { item: DiagramLegendItem }) {
  return item.kind === "line" ? (
    <span
      aria-hidden="true"
      className={`dgm-legend-line ${getToneClass(item.tone)}`}
      data-dashed={item.dashed || undefined}
    />
  ) : (
    <span aria-hidden="true" className="dgm-legend-stack" />
  );
}
