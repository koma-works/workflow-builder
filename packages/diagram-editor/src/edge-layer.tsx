import { useReactFlow, ViewportPortal } from "@xyflow/react";
import { type PointerEvent, useId, useRef } from "react";
import {
  getItems,
  keepAttached,
  moveEdgeEnd,
  setEdgePoints,
  updateEdgeById,
} from "./changes";
import type { DiagramData, DiagramEdge } from "./format";
import {
  cleanPoints,
  formatPath,
  moveSegment,
  type Point,
  parsePath,
  snapToBorder,
} from "./geometry";
import { ArrowMarkers, EdgeLabel, EdgeShape } from "./shapes";
import type { Commit } from "./use-history";

const DRAG_THRESHOLD = 3;
/** React Flow must not pan or select while these are dragged */
const NO_CANVAS_DRAG = "nopan nodrag";

type EdgeLayerProps = {
  diagram: DiagramData;
  saved: DiagramData;
  selectedId: string | null;
  onSelect: (id: string) => void;
  preview: (diagram: DiagramData) => void;
  commit: Commit;
};

/** Drags something on the canvas, and tells how far it went on the page */
function useCanvasDrag() {
  const { screenToFlowPosition } = useReactFlow();
  const cleanup = useRef<(() => void) | null>(null);

  return (
    event: PointerEvent,
    onMove: (at: Point, delta: Point) => void,
    onEnd: (isMoved: boolean) => void
  ) => {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    cleanup.current?.();
    const from = { x: event.clientX, y: event.clientY };
    const start = screenToFlowPosition(from, { snapToGrid: false });
    let isMoved = false;

    const move = ({ clientX, clientY }: globalThis.PointerEvent) => {
      isMoved ||=
        Math.hypot(clientX - from.x, clientY - from.y) >= DRAG_THRESHOLD;
      if (isMoved) {
        const at = screenToFlowPosition(
          { x: clientX, y: clientY },
          { snapToGrid: false }
        );
        onMove(at, { x: at.x - start.x, y: at.y - start.y });
      }
    };
    const stop = () => {
      cleanup.current?.();
      onEnd(isMoved);
    };
    cleanup.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      cleanup.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };
}

/** The arrows, drawn between the groups and the boxes */
export function EdgeLayer({
  diagram,
  saved,
  selectedId,
  onSelect,
  preview,
  commit,
}: EdgeLayerProps) {
  const markerPrefix = useId();
  const startDrag = useCanvasDrag();

  /** Changes one arrow while the pointer moves, as one step to undo */
  const dragEdge = (
    event: PointerEvent,
    edge: DiagramEdge,
    change: (original: DiagramEdge, at: Point, delta: Point) => DiagramEdge
  ) => {
    onSelect(edge.id);
    let latest: DiagramData | null = null;
    startDrag(
      event,
      (at, delta) => {
        latest = updateEdgeById(saved, edge.id, (original) =>
          change(original, at, delta)
        );
        preview(latest);
      },
      () => {
        if (latest) {
          commit(
            updateEdgeById(latest, edge.id, (moved) => {
              const points = parsePath(moved.path);
              return points
                ? { ...moved, path: formatPath(cleanPoints(points)) }
                : moved;
            })
          );
        }
      }
    );
  };

  const dragSegment = (event: PointerEvent, edge: DiagramEdge, index: number) =>
    dragEdge(event, edge, (original, _at, delta) => {
      const points = parsePath(original.path);
      return points
        ? setEdgePoints(
            original,
            keepAttached(saved, points, moveSegment(points, index, delta))
          )
        : original;
    });

  const dragEnd = (
    event: PointerEvent,
    edge: DiagramEdge,
    which: "start" | "end"
  ) =>
    dragEdge(event, edge, (original, at) => {
      const reach = 12;
      const target = getItems(saved).find(
        ({ key, outline }) =>
          at.x >= outline.x - reach &&
          at.x <= outline.x + outline.width + reach &&
          at.y >= outline.y - reach &&
          at.y <= outline.y + outline.height + reach &&
          // The inside of a group is a free place, only its border catches
          (key.startsWith("node:") ||
            at.x < outline.x + reach ||
            at.x > outline.x + outline.width - reach ||
            at.y < outline.y + reach ||
            at.y > outline.y + outline.height - reach)
      );
      return moveEdgeEnd(
        saved,
        original,
        which,
        target ? snapToBorder(at, target.outline) : at
      );
    });

  const dragLabel = (event: PointerEvent, edge: DiagramEdge) =>
    dragEdge(event, edge, (original, _at, delta) => ({
      ...original,
      label: {
        ...original.label,
        x: Math.max(0, Math.round(original.label.x + delta.x)),
        y: Math.max(0, Math.round(original.label.y + delta.y)),
      },
    }));

  const selected = diagram.edges.find(({ id }) => id === selectedId);
  const selectedPoints = selected && parsePath(selected.path);

  return (
    <ViewportPortal>
      <svg aria-hidden="true" className="dgm-layer dgm-layer-edges">
        <ArrowMarkers prefix={markerPrefix} />
        {diagram.edges.map((edge) => {
          const points = parsePath(edge.path);
          return (
            <g
              data-selected={edge.id === selectedId || undefined}
              key={edge.id}
            >
              <path className="dgm-edge-halo" d={edge.path} />
              <EdgeShape edge={edge} markerPrefix={markerPrefix} />
              {points ? (
                points.slice(1).map((point, index) => {
                  const from = points[index];
                  return (
                    <line
                      className={`dgm-edge-hit ${NO_CANVAS_DRAG}`}
                      data-axis={from.y === point.y ? "y" : "x"}
                      data-edge={edge.id}
                      key={`${from.x},${from.y},${point.x},${point.y}`}
                      onPointerDown={(event) => dragSegment(event, edge, index)}
                      x1={from.x}
                      x2={point.x}
                      y1={from.y}
                      y2={point.y}
                    />
                  );
                })
              ) : (
                <path
                  className={`dgm-edge-hit ${NO_CANVAS_DRAG}`}
                  d={edge.path}
                  data-edge={edge.id}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    onSelect(edge.id);
                  }}
                />
              )}
            </g>
          );
        })}
      </svg>
      <svg aria-hidden="true" className="dgm-layer dgm-layer-labels">
        {diagram.edges.map((edge) => (
          <g
            className={`dgm-label-handle ${NO_CANVAS_DRAG}`}
            key={edge.id}
            onPointerDown={(event) => dragLabel(event, edge)}
          >
            <EdgeLabel label={edge.label} />
          </g>
        ))}
        {selected &&
          selectedPoints &&
          (["start", "end"] as const).map((which) => {
            const point =
              which === "start"
                ? selectedPoints[0]
                : (selectedPoints.at(-1) as Point);
            return (
              <circle
                className={`dgm-edge-end ${NO_CANVAS_DRAG}`}
                cx={point.x}
                cy={point.y}
                data-end={which}
                key={which}
                onPointerDown={(event) => dragEnd(event, selected, which)}
                r={6}
              />
            );
          })}
      </svg>
    </ViewportPortal>
  );
}
