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
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type {
  ArchitectureDiagramData,
  DiagramEdge,
  DiagramGroup,
  DiagramLegendItem,
  DiagramNode,
  DiagramTone,
} from "./types";

/** Shapes draw with currentColor, so one text color sets the whole tone */
const TONE_CLASS: Record<DiagramTone, string> = {
  neutral: "text-muted-foreground",
  blue: "text-primary",
  amber: "text-warning",
  green: "text-green-700 dark:text-green-400",
  purple: "text-purple-700 dark:text-purple-400",
};

const TONES = Object.keys(TONE_CLASS) as DiagramTone[];

/** Below this width the diagram scrolls instead of shrinking further */
const MIN_WIDTH = 1280;

/** How far the mouse moves before a press counts as a drag, not a click */
const DRAG_THRESHOLD = 4;

function LegendItem({ item }: { item: DiagramLegendItem }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      {item.kind === "line" ? (
        <span
          aria-hidden="true"
          className={cn(
            "inline-block w-3.5 border-current border-t-2",
            item.dashed && "border-dashed",
            TONE_CLASS[item.tone]
          )}
        />
      ) : (
        <span
          aria-hidden="true"
          className="inline-block size-2.5 rounded-[1px] border border-muted-foreground/50 bg-card shadow-[2px_2px_0_var(--input)]"
        />
      )}
      {item.label}
    </li>
  );
}

function Group({ group }: { group: DiagramGroup }) {
  const isNeutral = group.tone === "neutral";
  return (
    <g className={TONE_CLASS[group.tone]}>
      <rect
        className={isNeutral ? "fill-background" : "fill-current"}
        fillOpacity={isNeutral ? 0.7 : 0.08}
        height={group.height}
        rx={2}
        stroke="currentColor"
        strokeDasharray="4 3"
        strokeOpacity={0.5}
        width={group.width}
        x={group.x}
        y={group.y}
      />
      <text
        className="uppercase"
        fill="currentColor"
        fontSize={10}
        fontWeight={600}
        letterSpacing="0.06em"
        x={group.x + 12}
        y={group.y + 18}
      >
        {group.label}
      </text>
    </g>
  );
}

function Edge({ edge, markerId }: { edge: DiagramEdge; markerId: string }) {
  const marker = `url(#${markerId})`;
  return (
    <path
      className={TONE_CLASS[edge.tone]}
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

function EdgeLabel({ label }: { label: DiagramEdge["label"] }) {
  return (
    <text
      className={cn(
        "pointer-events-none stroke-card",
        TONE_CLASS[label.tone ?? "neutral"]
      )}
      fill="currentColor"
      fontSize={11.5}
      paintOrder="stroke"
      strokeLinejoin="round"
      strokeWidth={4}
      textAnchor="middle"
      x={label.x}
      y={label.y}
    >
      {label.text}
    </text>
  );
}

function Node({
  node,
  isSelected,
  onSelect,
}: {
  node: DiagramNode;
  isSelected: boolean;
  onSelect: (id: string) => void;
}) {
  const { x, y, width, height } = node;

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
      aria-label={`${node.title} — ${node.subtitle}`}
      aria-pressed={isSelected}
      className="group cursor-pointer outline-none"
      onClick={() => onSelect(node.id)}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
    >
      {node.stacked &&
        [8, 4].map((offset) => (
          <rect
            className="fill-background stroke-muted-foreground/50"
            height={height}
            key={offset}
            rx={2}
            width={width}
            x={x + offset}
            y={y + offset}
          />
        ))}
      <rect
        className="pointer-events-none stroke-ring opacity-0 group-focus-visible:opacity-100"
        fill="none"
        height={height + 6}
        rx={4}
        strokeWidth={2}
        width={width + 6}
        x={x - 3}
        y={y - 3}
      />
      <rect
        className={
          isSelected
            ? "fill-accent stroke-primary"
            : "fill-card stroke-muted-foreground/50 group-hover:stroke-muted-foreground"
        }
        height={height}
        rx={2}
        strokeWidth={isSelected ? 2 : 1.4}
        width={width}
        x={x}
        y={y}
      />
      <text
        className="fill-foreground"
        fontSize={13}
        fontWeight={600}
        x={x + 13}
        y={y + 24}
      >
        {node.title}
      </text>
      <text
        className="fill-muted-foreground"
        fontSize={11}
        x={x + 13}
        y={y + 42}
      >
        {node.subtitle}
      </text>
      <text
        className="fill-muted-foreground/85"
        fontSize={10.5}
        x={x + 13}
        y={y + 58}
      >
        {node.note}
      </text>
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

type ArchitectureDiagramProps = {
  diagram: ArchitectureDiagramData;
  /** The node selected at first. Defaults to the first node. */
  defaultNodeId?: string;
  /** Shows the Close button when set */
  onClose?: () => void;
  className?: string;
};

/**
 * An architecture diagram with selectable boxes, a legend, and details of the
 * selected box below it. What it draws comes from `diagram`.
 */
export function ArchitectureDiagram({
  diagram,
  defaultNodeId,
  onClose,
  className,
}: ArchitectureDiagramProps) {
  const [selectedId, setSelectedId] = useState(defaultNodeId);
  const markerPrefix = useId();
  const dragToScroll = useDragToScroll();

  const selected =
    diagram.nodes.find((node) => node.id === selectedId) ?? diagram.nodes[0];

  return (
    <div
      className={cn(
        "flex max-h-[92vh] w-full max-w-[1440px] flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-2xl",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-background px-4 py-2.5">
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
          {diagram.legend.map((item) => (
            <LegendItem item={item} key={item.label} />
          ))}
        </ul>
        {onClose && (
          <Button
            aria-label="Close diagram"
            className="h-7 gap-1.5 px-2.5 font-mono text-[11px]"
            onClick={onClose}
            size="sm"
            type="button"
            variant="outline"
          >
            <X className="size-3.5" />
            Close
          </Button>
        )}
      </div>

      <section
        aria-label={diagram.title}
        className="w-0 min-w-full flex-1 cursor-grab overflow-auto p-4 outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:cursor-grabbing sm:p-6 [&::-webkit-scrollbar]:hidden"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys scroll it when focused
        tabIndex={0}
        {...dragToScroll}
      >
        <svg
          className="block h-auto w-full select-none font-mono"
          style={{ minWidth: MIN_WIDTH }}
          viewBox={`0 0 ${diagram.width} ${diagram.height}`}
        >
          <title>{diagram.title}</title>
          <defs>
            {TONES.map((tone) => (
              <marker
                className={TONE_CLASS[tone]}
                id={`${markerPrefix}-${tone}`}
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
          {diagram.groups.map((group) => (
            <Group group={group} key={group.label} />
          ))}
          {diagram.edges.map((edge) => (
            <Edge
              edge={edge}
              key={edge.id}
              markerId={`${markerPrefix}-${edge.tone}`}
            />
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
        <div
          aria-live="polite"
          className="flex min-h-[4.5rem] flex-wrap items-baseline justify-between gap-x-5 gap-y-1.5 border-t bg-background px-4 py-3"
        >
          <div className="max-w-2xl">
            <p className="font-mono font-semibold text-[12.5px]">
              {selected.title} · {selected.subtitle}
            </p>
            {selected.description && (
              <p className="mt-1 text-[12.5px] text-muted-foreground leading-relaxed">
                {selected.description}
              </p>
            )}
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">
            {selected.footnote ?? selected.note}
          </p>
        </div>
      )}
    </div>
  );
}
