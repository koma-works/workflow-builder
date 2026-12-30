import {
  Background,
  ConnectionLineType,
  ConnectionMode,
  Controls,
  Handle,
  type Node,
  type NodeChange,
  type NodeProps,
  NodeResizer,
  type OnConnect,
  Position,
  ReactFlow,
  SelectionMode,
  ViewportPortal,
} from "@xyflow/react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  changeRects,
  connect,
  findGroup,
  findNode,
  type Guide,
  getItems,
  type Item,
  type ItemKey,
  moveItems,
  snapToOthers,
  withContents,
} from "./changes";
import { EdgeLayer } from "./edge-layer";
import type { DiagramData } from "./format";
import type { Rect, Side } from "./geometry";
import { type Selection, selectEdge, selectItems } from "./selection";
import { GroupShape, NodeShape } from "./shapes";
import type { Commit } from "./use-history";

const SIDES: { side: Side; position: Position }[] = [
  { side: "top", position: Position.Top },
  { side: "right", position: Position.Right },
  { side: "bottom", position: Position.Bottom },
  { side: "left", position: Position.Left },
];

const MIN_SIZE = { minWidth: 40, minHeight: 24 };
const FIT_VIEW = { padding: 0.06, maxZoom: 1.1 };

type CanvasContextValue = {
  diagram: DiagramData;
  onResizeStart: () => void;
  onResize: (key: ItemKey, rect: Rect) => void;
  onResizeEnd: () => void;
};

const CanvasContext = createContext<CanvasContextValue | null>(null);

function useCanvasContext(): CanvasContextValue {
  const value = useContext(CanvasContext);
  if (!value) {
    throw new Error("Only used inside the diagram canvas");
  }
  return value;
}

function Resizer({ id, isVisible }: { id: string; isVisible: boolean }) {
  const { onResizeStart, onResize, onResizeEnd } = useCanvasContext();
  return (
    <NodeResizer
      isVisible={isVisible}
      {...MIN_SIZE}
      onResize={(_event, { x, y, width, height }) =>
        onResize(id, { x, y, width, height })
      }
      onResizeEnd={onResizeEnd}
      onResizeStart={onResizeStart}
    />
  );
}

function BoxNode({ id, selected, width = 0, height = 0 }: NodeProps) {
  const { diagram } = useCanvasContext();
  const node = findNode(diagram, id);
  if (!node) {
    return null;
  }
  return (
    <>
      <svg
        aria-hidden="true"
        className="dgm-shape"
        height={height}
        width={width}
      >
        <NodeShape isSelected={selected} node={{ ...node, x: 0, y: 0 }} />
      </svg>
      <Resizer id={id} isVisible={selected} />
      {SIDES.map(({ side, position }) => (
        <Handle
          className="dgm-handle"
          id={side}
          key={side}
          position={position}
          type="source"
        />
      ))}
    </>
  );
}

function GroupNode({ id, selected, width = 0, height = 0 }: NodeProps) {
  const { diagram } = useCanvasContext();
  const group = findGroup(diagram, id);
  if (!group) {
    return null;
  }
  return (
    <>
      <svg
        aria-hidden="true"
        className="dgm-shape"
        height={height}
        width={width}
      >
        <GroupShape group={{ ...group, x: 0, y: 0 }} />
        {selected && (
          <rect
            className="dgm-group-selected"
            height={height}
            rx={2}
            width={width}
          />
        )}
      </svg>
      <Resizer id={id} isVisible={selected} />
    </>
  );
}

const NODE_TYPES = { box: BoxNode, frame: GroupNode };

function toCanvasNodes(diagram: DiagramData, selected: Set<ItemKey>): Node[] {
  return getItems(diagram).map(({ key, rect }) => {
    const { width, height } = rect;
    const node = findNode(diagram, key);
    const name = node?.title ?? findGroup(diagram, key)?.label;
    return {
      id: key,
      type: node ? "box" : "frame",
      position: { x: rect.x, y: rect.y },
      width,
      height,
      measured: { width, height },
      selected: selected.has(key),
      zIndex: node ? 2 : 0,
      ariaLabel: node ? `Box ${name}` : `Group ${name}`,
      data: {},
    };
  });
}

type CanvasProps = {
  diagram: DiagramData;
  saved: DiagramData;
  selection: Selection;
  onSelectionChange: (selection: Selection) => void;
  preview: (diagram: DiagramData) => void;
  commit: Commit;
};

/** The page with everything on it, to select, move, resize and connect */
export function Canvas({
  diagram,
  saved,
  selection,
  onSelectionChange,
  preview,
  commit,
}: CanvasProps) {
  const [guides, setGuides] = useState<Guide[]>([]);
  // What is being dragged, as it was before
  const dragged = useRef<{ keys: ItemKey[]; items: Item[] } | null>(null);
  const isResizing = useRef(false);
  const latest = useRef<DiagramData | null>(null);

  const nodes = useMemo(
    () => toCanvasNodes(diagram, selection.items),
    [diagram, selection.items]
  );

  const show = useCallback(
    (next: DiagramData) => {
      latest.current = next;
      preview(next);
    },
    [preview]
  );

  const finish = useCallback(() => {
    setGuides([]);
    dragged.current = null;
    isResizing.current = false;
    if (latest.current) {
      commit(latest.current);
      latest.current = null;
    }
  }, [commit]);

  const updateSelection = (changes: NodeChange[]) => {
    const selects = changes.filter((change) => change.type === "select");
    if (selects.length === 0) {
      return;
    }
    const selected = new Set(selection.items);
    for (const change of selects) {
      if (change.selected) {
        selected.add(change.id);
      } else {
        selected.delete(change.id);
      }
    }
    if (selected.size > 0 || !selection.edgeId) {
      onSelectionChange(selectItems(selected));
    }
  };

  const handleNodesChange = (changes: NodeChange[]) => {
    updateSelection(changes);
    // Drags and resizing are handled below, the rest are arrow keys
    if (dragged.current || isResizing.current) {
      return;
    }
    const moves = new Map(
      changes.flatMap((change) =>
        change.type === "position" && change.position
          ? [[change.id, change.position] as const]
          : []
      )
    );
    const items = withContents(saved, moves.keys());
    const first = items.find(({ key }) => moves.has(key));
    const to = first && moves.get(first.key);
    if (first && to) {
      commit(
        moveItems(saved, items, {
          x: to.x - first.rect.x,
          y: to.y - first.rect.y,
        }),
        "arrow-keys"
      );
    }
  };

  const handleDragStart = (_event: unknown, _node: Node, moving: Node[]) => {
    const keys = moving.map(({ id }) => id);
    dragged.current = { keys, items: withContents(saved, keys) };
  };

  const handleDrag = (
    event: { altKey: boolean },
    _node: Node,
    moving: Node[]
  ) => {
    const drag = dragged.current;
    const node = moving[0];
    const item = drag?.items.find(({ key }) => key === node?.id);
    if (!(drag && item)) {
      return;
    }
    const delta = {
      x: node.position.x - item.rect.x,
      y: node.position.y - item.rect.y,
    };
    // Hold Alt to place something freely
    const snapped = event.altKey
      ? { delta, guides: [] }
      : snapToOthers(saved, drag.items, delta);
    setGuides(snapped.guides);
    show(moveItems(saved, drag.items, snapped.delta));
  };

  const handleConnect: OnConnect = ({
    source,
    sourceHandle,
    target,
    targetHandle,
  }) => {
    const result = connect(
      saved,
      { key: source, side: (sourceHandle ?? "right") as Side },
      { key: target, side: (targetHandle ?? "left") as Side }
    );
    if (result) {
      commit(result.diagram);
      onSelectionChange(selectEdge(result.edgeId));
    }
  };

  const context = useMemo(
    () => ({
      diagram,
      onResizeStart: () => {
        isResizing.current = true;
      },
      onResize: (key: ItemKey, rect: Rect) => {
        const x = Math.max(0, Math.round(rect.x));
        const y = Math.max(0, Math.round(rect.y));
        show(
          changeRects(
            saved,
            new Map([
              [
                key,
                {
                  x,
                  y,
                  width: Math.round(rect.x + rect.width) - x,
                  height: Math.round(rect.y + rect.height) - y,
                },
              ],
            ])
          )
        );
      },
      onResizeEnd: finish,
    }),
    [diagram, saved, show, finish]
  );

  return (
    <CanvasContext.Provider value={context}>
      <ReactFlow
        connectionLineType={ConnectionLineType.SmoothStep}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={28}
        deleteKeyCode={null}
        elevateNodesOnSelect={false}
        fitView
        fitViewOptions={FIT_VIEW}
        maxZoom={3}
        minZoom={0.15}
        nodes={nodes}
        nodeTypes={NODE_TYPES}
        onConnect={handleConnect}
        onNodeDrag={handleDrag}
        onNodeDragStart={handleDragStart}
        onNodeDragStop={finish}
        onNodesChange={handleNodesChange}
        onPaneClick={() => onSelectionChange(selectItems([]))}
        onSelectionDrag={(event, moving) =>
          moving[0] && handleDrag(event, moving[0], moving)
        }
        onSelectionDragStart={(event, moving) =>
          moving[0] && handleDragStart(event, moving[0], moving)
        }
        onSelectionDragStop={finish}
        selectionMode={SelectionMode.Full}
        zIndexMode="manual"
        zoomOnDoubleClick={false}
      >
        <Background
          bgColor="var(--dgm-canvas)"
          color="var(--dgm-line)"
          gap={24}
          size={2}
        />
        <Controls
          fitViewOptions={FIT_VIEW}
          position="bottom-left"
          showInteractive={false}
        />
        <ViewportPortal>
          <div
            className="dgm-page"
            style={{ width: diagram.width, height: diagram.height }}
          />
          {guides.map(({ axis, at }) => (
            <div
              className="dgm-guide"
              key={axis}
              style={
                axis === "x"
                  ? { left: at, top: 0, width: 1, height: diagram.height }
                  : { top: at, left: 0, height: 1, width: diagram.width }
              }
            />
          ))}
        </ViewportPortal>
        <EdgeLayer
          commit={commit}
          diagram={diagram}
          onSelect={(id) => onSelectionChange(selectEdge(id))}
          preview={preview}
          saved={saved}
          selectedId={selection.edgeId}
        />
      </ReactFlow>
    </CanvasContext.Provider>
  );
}
