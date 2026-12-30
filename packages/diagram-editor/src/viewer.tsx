"use client";

import { X } from "lucide-react";
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  useId,
  useRef,
  useState,
} from "react";
import type { DiagramData, DiagramNode } from "./format";
import {
  ArrowMarkers,
  EdgeLabel,
  EdgeShape,
  GroupShape,
  LegendSample,
  NodeShape,
} from "./shapes";

/** Below this width the diagram scrolls instead of shrinking further */
const MIN_WIDTH = 1280;

/** A small diagram isn't blown up to the width of the page */
const MAX_ENLARGEMENT = 1.25;

/** How far the mouse moves before a press counts as a drag, not a click */
const DRAG_THRESHOLD = 4;

function Node({
  node,
  isSelected,
  onSelect,
}: {
  node: DiagramNode;
  isSelected: boolean;
  onSelect: (id: string) => void;
}) {
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      // Space would scroll the diagram
      event.preventDefault();
      onSelect(node.id);
    }
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: an SVG can't contain a <button>
    <g
      aria-label={[node.title, node.subtitle].filter(Boolean).join(" — ")}
      aria-pressed={isSelected}
      className="dgm-node"
      onClick={() => onSelect(node.id)}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
    >
      <NodeShape isSelected={isSelected} node={node} />
    </g>
  );
}

/** Lets the mouse drag a scroll area. Touch already scrolls it natively. */
function useDragToScroll() {
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const hasDragged = useRef(false);

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      hasDragged.current = false;
      if (event.pointerType === "mouse" && event.button === 0) {
        const { scrollLeft, scrollTop } = event.currentTarget;
        drag.current = {
          x: event.clientX,
          y: event.clientY,
          left: scrollLeft,
          top: scrollTop,
        };
      }
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const start = drag.current;
      if (!start) {
        return;
      }
      if (event.buttons === 0) {
        // The button was released outside the area
        drag.current = null;
        return;
      }
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      const area = event.currentTarget;
      if (!hasDragged.current) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) {
          return;
        }
        hasDragged.current = true;
        area.setPointerCapture(event.pointerId);
      }
      area.scrollLeft = start.left - dx;
      area.scrollTop = start.top - dy;
    },
    onPointerUp: () => {
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
    // A drag that ends on a node must not select it
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (hasDragged.current) {
        hasDragged.current = false;
        event.stopPropagation();
      }
    },
  };
}

export type DiagramViewerProps = {
  diagram: DiagramData;
  /** The node selected at first. Defaults to the first node. */
  defaultNodeId?: string;
  /** Shows the Close button when set */
  onClose?: () => void;
  className?: string;
};

/**
 * A diagram with selectable boxes, a legend, and details of the selected box
 * below it.
 */
export function DiagramViewer({
  diagram,
  defaultNodeId,
  onClose,
  className = "",
}: DiagramViewerProps) {
  const [selectedId, setSelectedId] = useState(defaultNodeId);
  const markerPrefix = useId();
  const dragToScroll = useDragToScroll();

  const selected =
    diagram.nodes.find((node) => node.id === selectedId) ?? diagram.nodes[0];

  return (
    <div className={`dgm dgm-viewer ${className}`}>
      {(diagram.legend.length > 0 || onClose) && (
        <div className="dgm-viewer-bar">
          <ul className="dgm-legend">
            {diagram.legend.map((item) => (
              <li key={`${item.kind}-${item.label}`}>
                <LegendSample item={item} />
                {item.label}
              </li>
            ))}
          </ul>
          {onClose && (
            <button
              aria-label="Close diagram"
              className="dgm-button"
              onClick={onClose}
              type="button"
            >
              <X />
              Close
            </button>
          )}
        </div>
      )}

      <section
        aria-label={diagram.title}
        className="dgm-viewer-scroll"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys scroll it when focused
        tabIndex={0}
        {...dragToScroll}
      >
        <svg
          className="dgm-svg"
          style={{
            minWidth: Math.min(MIN_WIDTH, diagram.width),
            maxWidth:
              diagram.width < MIN_WIDTH
                ? diagram.width * MAX_ENLARGEMENT
                : undefined,
          }}
          viewBox={`0 0 ${diagram.width} ${diagram.height}`}
        >
          <title>{diagram.title}</title>
          <ArrowMarkers prefix={markerPrefix} />
          {diagram.groups.map((group) => (
            <GroupShape
              group={group}
              key={`${group.label}-${group.x}-${group.y}`}
            />
          ))}
          {diagram.edges.map((edge) => (
            <EdgeShape edge={edge} key={edge.id} markerPrefix={markerPrefix} />
          ))}
          {diagram.nodes.map((node) => (
            <Node
              isSelected={node.id === selected?.id}
              key={node.id}
              node={node}
              onSelect={setSelectedId}
            />
          ))}
          {diagram.edges.map((edge) => (
            <EdgeLabel key={edge.id} label={edge.label} />
          ))}
        </svg>
      </section>

      {selected && (
        <div aria-live="polite" className="dgm-details">
          <div className="dgm-details-text">
            <p className="dgm-details-title">
              {[selected.title, selected.subtitle].filter(Boolean).join(" · ")}
            </p>
            {selected.description && (
              <p className="dgm-details-description">{selected.description}</p>
            )}
          </div>
          <p className="dgm-details-footnote">
            {selected.footnote ?? selected.note}
          </p>
        </div>
      )}
    </div>
  );
}
