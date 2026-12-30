import type {
  DiagramData,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
} from "./format";
import {
  clamp,
  formatPath,
  getLabelPosition,
  getNearestSide,
  getSideCenter,
  leavesOutward,
  mapPoint,
  moveEnds,
  moveLabel,
  type Point,
  parsePath,
  type Rect,
  type RouteEnd,
  route,
  type Side,
} from "./geometry";

/**
 * Changes to a diagram. Each function returns a new one. Arrows don't name the
 * boxes they connect, so an end belongs to the box whose border it touches.
 */

/** Names a box or a group on the canvas: "node:<id>" or "group:<index>" */
export type ItemKey = string;

export type Item = {
  key: ItemKey;
  rect: Rect;
  /** The rectangle including the stack drawn behind it */
  outline: Rect;
};

type Attachment = { key: ItemKey; rect: Rect; side: Side };

const STACK_OFFSET = 8;
const PAGE_MARGIN = 16;
const NODE_PREFIX = "node:";
const GROUP_PREFIX = "group:";
/** An arrow belongs to a border when it ends closer to it than this */
const REACH = 4;

export const getNodeKey = (id: string): ItemKey => `${NODE_PREFIX}${id}`;
export const getGroupKey = (index: number): ItemKey =>
  `${GROUP_PREFIX}${index}`;

function toRect({ x, y, width, height }: Rect): Rect {
  return { x, y, width, height };
}

/** Boxes first, so an arrow prefers a box over the frame around it */
export function getItems(diagram: DiagramData): Item[] {
  return [
    ...diagram.nodes.map((node) => {
      const rect = toRect(node);
      return {
        key: getNodeKey(node.id),
        rect,
        outline: node.stacked
          ? {
              ...rect,
              width: rect.width + STACK_OFFSET,
              height: rect.height + STACK_OFFSET,
            }
          : rect,
      };
    }),
    ...diagram.groups.map((group, index) => {
      const rect = toRect(group);
      return { key: getGroupKey(index), rect, outline: rect };
    }),
  ];
}

export function findNode(
  diagram: DiagramData,
  key: ItemKey
): DiagramNode | undefined {
  return diagram.nodes.find((node) => getNodeKey(node.id) === key);
}

export function findGroup(
  diagram: DiagramData,
  key: ItemKey
): DiagramGroup | undefined {
  return diagram.groups.find((_, index) => getGroupKey(index) === key);
}

/** The box or group that an end of an arrow touches */
export function findAttachment(point: Point, items: Item[]): Attachment | null {
  let best: (Attachment & { distance: number }) | null = null;
  for (const { key, rect, outline } of items) {
    // A stack can be touched at the box itself or at the boxes behind it
    for (const border of rect === outline ? [rect] : [outline, rect]) {
      const nearest = getNearestSide(point, border);
      const distance = Math.abs(nearest.distance);
      if (nearest.isBeside && distance < (best?.distance ?? REACH)) {
        best = { key, rect: outline, side: nearest.side, distance };
      }
    }
  }
  return best;
}

/** The boxes an arrow between two ends should not run behind */
function getObstacles(items: Item[], ends: RouteEnd[]): Rect[] {
  return items
    .filter(
      ({ key, outline }) =>
        key.startsWith(NODE_PREFIX) &&
        !ends.some(({ point }) => getGap(point, outline) < REACH)
    )
    .map(({ outline }) => outline);
}

/** How far a point is outside a rectangle, 0 when it is inside */
function getGap({ x, y }: Point, rect: Rect): number {
  return Math.max(
    rect.x - x,
    x - rect.x - rect.width,
    rect.y - y,
    y - rect.y - rect.height,
    0
  );
}

function findRoute(items: Item[], start: RouteEnd, end: RouteEnd): Point[] {
  return route(start, end, getObstacles(items, [start, end]));
}

/** The page never cuts off what is on it */
export function growPage(diagram: DiagramData): DiagramData {
  const { right, bottom } = getContentEnd(diagram);
  const width = Math.max(diagram.width, Math.ceil(right + PAGE_MARGIN));
  const height = Math.max(diagram.height, Math.ceil(bottom + PAGE_MARGIN));
  return width === diagram.width && height === diagram.height
    ? diagram
    : { ...diagram, width, height };
}

function getContentEnd(diagram: DiagramData): {
  right: number;
  bottom: number;
} {
  let right = 0;
  let bottom = 0;
  for (const { outline } of getItems(diagram)) {
    right = Math.max(right, outline.x + outline.width);
    bottom = Math.max(bottom, outline.y + outline.height);
  }
  for (const edge of diagram.edges) {
    for (const { x, y } of parsePath(edge.path) ?? []) {
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  return { right, bottom };
}

/** Makes the page as small as its content allows */
export function trimPage(diagram: DiagramData): DiagramData {
  const { right, bottom } = getContentEnd(diagram);
  return right === 0
    ? diagram
    : {
        ...diagram,
        width: Math.ceil(right + PAGE_MARGIN),
        height: Math.ceil(bottom + PAGE_MARGIN),
      };
}

/** Gives an arrow a new line. Its label moves along. */
export function setEdgePoints(edge: DiagramEdge, points: Point[]): DiagramEdge {
  const before = parsePath(edge.path);
  const position = before
    ? moveLabel(edge.label, before, points)
    : getLabelPosition(points);
  return {
    ...edge,
    path: formatPath(points),
    label: { ...edge.label, ...position },
  };
}

function isWrongWay(points: Point[], start: RouteEnd | null) {
  return start !== null && !leavesOutward(points[0], points[1], start.side);
}

/** Puts the ends of an arrow in new places, and finds a new way if needed */
function updateEdge(
  items: Item[],
  edge: DiagramEdge,
  points: Point[],
  start: { point: Point; attachment: RouteEnd | null },
  end: { point: Point; attachment: RouteEnd | null }
): DiagramEdge {
  const moved = moveEnds(points, start.point, end.point);
  if (
    start.attachment &&
    end.attachment &&
    (isWrongWay(moved, start.attachment) ||
      isWrongWay([...moved].reverse(), end.attachment))
  ) {
    return setEdgePoints(
      edge,
      findRoute(items, start.attachment, end.attachment)
    );
  }
  return setEdgePoints(edge, moved);
}

/** Moves and resizes boxes and groups, with the arrows that touch them */
export function changeRects(
  diagram: DiagramData,
  rects: Map<ItemKey, Rect>
): DiagramData {
  const items = getItems(diagram);

  const follow = (point: Point) => {
    const attachment = findAttachment(point, items);
    const item = items.find(({ key }) => key === attachment?.key);
    if (!(attachment && item)) {
      return { point, attachment: null, hasMoved: false };
    }
    const rect = rects.get(item.key);
    if (!rect) {
      return { point, attachment: { ...attachment, point }, hasMoved: false };
    }
    const outline = {
      ...rect,
      width: rect.width + item.outline.width - item.rect.width,
      height: rect.height + item.outline.height - item.rect.height,
    };
    const to = mapPoint(point, item.outline, outline);
    return {
      point: to,
      attachment: { point: to, side: attachment.side, rect: outline },
      hasMoved: true,
    };
  };

  const nodes = diagram.nodes.map((node) => ({
    ...node,
    ...rects.get(getNodeKey(node.id)),
  }));
  const groups = diagram.groups.map((group, index) => ({
    ...group,
    ...rects.get(getGroupKey(index)),
  }));
  const movedItems = getItems({ ...diagram, nodes, groups });

  const edges = diagram.edges.map((edge) => {
    const points = parsePath(edge.path);
    if (!points) {
      return edge;
    }
    const start = follow(points[0]);
    const end = follow(points.at(-1) as Point);
    return start.hasMoved || end.hasMoved
      ? updateEdge(movedItems, edge, points, start, end)
      : edge;
  });

  return { ...diagram, edges, nodes, groups };
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/** The given items, and everything inside the groups among them */
export function withContents(
  diagram: DiagramData,
  keys: Iterable<ItemKey>
): Item[] {
  const items = getItems(diagram);
  const chosen = new Set(keys);
  const frames = items.filter(
    ({ key }) => chosen.has(key) && key.startsWith(GROUP_PREFIX)
  );
  return items.filter(
    ({ key, rect }) =>
      chosen.has(key) || frames.some((frame) => contains(frame.rect, rect))
  );
}

/** Moves items by the same distance, but not off the top left of the page */
export function moveItems(
  diagram: DiagramData,
  moving: Item[],
  delta: Point
): DiagramData {
  if (moving.length === 0) {
    return diagram;
  }
  const left = Math.min(...moving.map(({ rect }) => rect.x));
  const top = Math.min(...moving.map(({ rect }) => rect.y));
  const dx = Math.max(Math.round(delta.x), -left);
  const dy = Math.max(Math.round(delta.y), -top);
  return changeRects(
    diagram,
    new Map(
      moving.map(({ key, rect }) => [
        key,
        { ...rect, x: rect.x + dx, y: rect.y + dy },
      ])
    )
  );
}

const NOT_IN_ID = /[^a-z0-9]+/g;
const EDGE_DASHES = /^-+|-+$/g;

function createId(text: string, taken: { id: string }[]): string {
  const base =
    text.toLowerCase().replace(NOT_IN_ID, "-").replace(EDGE_DASHES, "") ||
    "item";
  const ids = new Set(taken.map(({ id }) => id));
  let id = base;
  for (let number = 2; ids.has(id); number += 1) {
    id = `${base}-${number}`;
  }
  return id;
}

function overlaps(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

const PLACE_STEP = 24;
const PLACE_RINGS = 40;

/** The closest place where a new rectangle doesn't cover anything */
function findFreePlace(rect: Rect, taken: Rect[]): Rect {
  const start = {
    ...rect,
    x: Math.max(0, Math.round(rect.x)),
    y: Math.max(0, Math.round(rect.y)),
  };
  for (let ring = 0; ring <= PLACE_RINGS; ring += 1) {
    for (let column = -ring; column <= ring; column += 1) {
      const isEdge = Math.abs(column) === ring;
      for (let row = -ring; row <= ring; row += isEdge ? 1 : 2 * ring) {
        const place = {
          ...start,
          x: start.x + column * PLACE_STEP,
          y: start.y + row * PLACE_STEP,
        };
        const isFree =
          place.x >= 0 &&
          place.y >= 0 &&
          !taken.some((other) => overlaps(place, other, 12));
        if (isFree) {
          return place;
        }
      }
    }
  }
  return start;
}

export function addNode(
  diagram: DiagramData,
  center: Point
): { diagram: DiagramData; key: ItemKey } {
  const size = { width: 188, height: 72 };
  const node: DiagramNode = {
    id: createId("New box", diagram.nodes),
    title: "New box",
    subtitle: "",
    note: "",
    ...findFreePlace(
      {
        ...size,
        x: center.x - size.width / 2,
        y: center.y - size.height / 2,
      },
      getItems(diagram)
        .filter(({ key }) => key.startsWith(NODE_PREFIX))
        .map(({ outline }) => outline)
    ),
  };
  return {
    diagram: { ...diagram, nodes: [...diagram.nodes, node] },
    key: getNodeKey(node.id),
  };
}

export function addGroup(
  diagram: DiagramData,
  center: Point,
  around: Item[]
): { diagram: DiagramData; key: ItemKey } {
  let rect: Rect;
  if (around.length > 0) {
    // Room for the group's name above the boxes
    const x = Math.max(0, Math.min(...around.map((i) => i.outline.x)) - 16);
    const y = Math.max(0, Math.min(...around.map((i) => i.outline.y)) - 32);
    const right = Math.max(
      ...around.map(({ outline }) => outline.x + outline.width)
    );
    const bottom = Math.max(
      ...around.map(({ outline }) => outline.y + outline.height)
    );
    rect = { x, y, width: right + 16 - x, height: bottom + 16 - y };
  } else {
    rect = findFreePlace(
      { x: center.x - 122, y: center.y - 70, width: 244, height: 140 },
      getItems(diagram).map(({ outline }) => outline)
    );
  }
  return {
    diagram: {
      ...diagram,
      groups: [
        ...diagram.groups,
        { label: "New group", tone: "neutral", ...rect },
      ],
    },
    key: getGroupKey(diagram.groups.length),
  };
}

/** Draws a new arrow from one side of a box to a side of another */
export function connect(
  diagram: DiagramData,
  from: { key: ItemKey; side: Side },
  to: { key: ItemKey; side: Side }
): { diagram: DiagramData; edgeId: string } | null {
  const items = getItems(diagram);
  const toEnd = ({ key, side }: { key: ItemKey; side: Side }) => {
    const item = items.find((candidate) => candidate.key === key);
    return (
      item && {
        side,
        rect: item.outline,
        point: getSideCenter(item.outline, side),
      }
    );
  };
  const start = toEnd(from);
  const end = toEnd(to);
  if (!(start && end) || from.key === to.key) {
    return null;
  }
  const points = findRoute(items, start, end);
  const edge: DiagramEdge = {
    id: createId(
      `${findNode(diagram, from.key)?.id ?? "group"}-to-${findNode(diagram, to.key)?.id ?? "group"}`,
      diagram.edges
    ),
    path: formatPath(points),
    tone: "blue",
    label: { text: "", ...getLabelPosition(points) },
  };
  return {
    diagram: { ...diagram, edges: [...diagram.edges, edge] },
    edgeId: edge.id,
  };
}

function getEnds(points: Point[], items: Item[]): [RouteEnd, RouteEnd] {
  const start = points[0];
  const end = points.at(-1) as Point;
  const toEnd = (point: Point, other: Point): RouteEnd => {
    const attachment = findAttachment(point, items);
    if (attachment) {
      return { point, side: attachment.side, rect: attachment.rect };
    }
    // A loose end points at the other one
    const isSideways =
      Math.abs(other.x - point.x) >= Math.abs(other.y - point.y);
    if (isSideways) {
      return { point, side: other.x >= point.x ? "right" : "left" };
    }
    return { point, side: other.y >= point.y ? "bottom" : "top" };
  };
  return [toEnd(start, end), toEnd(end, start)];
}

/** Finds the shortest square line between the ends an arrow has now */
export function rerouteEdge(
  diagram: DiagramData,
  edge: DiagramEdge
): DiagramEdge {
  const points = parsePath(edge.path);
  if (!points) {
    return edge;
  }
  const items = getItems(diagram);
  return setEdgePoints(edge, findRoute(items, ...getEnds(points, items)));
}

/** Moves one end of an arrow to a box, or to a place on the page */
export function moveEdgeEnd(
  diagram: DiagramData,
  edge: DiagramEdge,
  which: "start" | "end",
  to: RouteEnd | Point
): DiagramEdge {
  const points = parsePath(edge.path);
  if (!points) {
    return edge;
  }
  const point = "point" in to ? to.point : to;
  const place = {
    x: Math.max(0, Math.round(point.x)),
    y: Math.max(0, Math.round(point.y)),
  };
  const moved =
    which === "start" ? [place, points.at(-1) as Point] : [points[0], place];
  const items = getItems(diagram);
  const [start, end] = getEnds(moved, items);
  if ("point" in to) {
    return setEdgePoints(
      edge,
      which === "start"
        ? findRoute(items, to, end)
        : findRoute(items, start, to)
    );
  }
  return setEdgePoints(edge, findRoute(items, start, end));
}

/** Keeps the ends of an arrow on the boxes they touched before */
export function keepAttached(
  diagram: DiagramData,
  before: Point[],
  after: Point[]
): Point[] {
  const items = getItems(diagram);
  const hold = (from: Point, to: Point): Point => {
    const rect = findAttachment(from, items)?.rect;
    if (!rect) {
      return to;
    }
    return {
      x:
        from.x > rect.x && from.x < rect.x + rect.width
          ? clamp(to.x, rect.x + 4, rect.x + rect.width - 4)
          : from.x,
      y:
        from.y > rect.y && from.y < rect.y + rect.height
          ? clamp(to.y, rect.y + 4, rect.y + rect.height - 4)
          : from.y,
    };
  };
  return moveEnds(
    after,
    hold(before[0], after[0]),
    hold(before.at(-1) as Point, after.at(-1) as Point)
  );
}

export function updateNode(
  diagram: DiagramData,
  key: ItemKey,
  change: Partial<DiagramNode>
): DiagramData {
  return {
    ...diagram,
    nodes: diagram.nodes.map((node) =>
      getNodeKey(node.id) === key ? { ...node, ...change } : node
    ),
  };
}

export function updateGroup(
  diagram: DiagramData,
  key: ItemKey,
  change: Partial<DiagramGroup>
): DiagramData {
  return {
    ...diagram,
    groups: diagram.groups.map((group, index) =>
      getGroupKey(index) === key ? { ...group, ...change } : group
    ),
  };
}

export function updateEdgeById(
  diagram: DiagramData,
  id: string,
  update: (edge: DiagramEdge) => DiagramEdge
): DiagramData {
  return {
    ...diagram,
    edges: diagram.edges.map((edge) => (edge.id === id ? update(edge) : edge)),
  };
}

export function removeEdge(diagram: DiagramData, id: string): DiagramData {
  return { ...diagram, edges: diagram.edges.filter((edge) => edge.id !== id) };
}

/** Removes items, and the arrows that touch them. A group's boxes stay. */
export function removeItems(
  diagram: DiagramData,
  keys: Set<ItemKey>
): DiagramData {
  const items = getItems(diagram);
  const isRemoved = (point: Point) =>
    keys.has(findAttachment(point, items)?.key ?? "");
  return {
    ...diagram,
    nodes: diagram.nodes.filter((node) => !keys.has(getNodeKey(node.id))),
    groups: diagram.groups.filter((_, index) => !keys.has(getGroupKey(index))),
    edges: diagram.edges.filter((edge) => {
      const points = parsePath(edge.path);
      return !(
        points &&
        (isRemoved(points[0]) || isRemoved(points.at(-1) as Point))
      );
    }),
  };
}

const COPY_OFFSET = 24;

/** Copies items, with what is in the groups and the arrows between them */
export function duplicateItems(
  diagram: DiagramData,
  keys: Set<ItemKey>
): { diagram: DiagramData; keys: Set<ItemKey> } {
  const items = getItems(diagram);
  const copied = new Set(withContents(diagram, keys).map(({ key }) => key));
  const nodes = [...diagram.nodes];
  const groups = [...diagram.groups];
  const edges = [...diagram.edges];
  const newKeys = new Set<ItemKey>();
  const shift = <T extends Point>(value: T): T => ({
    ...value,
    x: value.x + COPY_OFFSET,
    y: value.y + COPY_OFFSET,
  });

  for (const node of diagram.nodes) {
    if (copied.has(getNodeKey(node.id))) {
      const copy = { ...shift(node), id: createId(node.id, nodes) };
      nodes.push(copy);
      newKeys.add(getNodeKey(copy.id));
    }
  }
  for (const [index, group] of diagram.groups.entries()) {
    if (copied.has(getGroupKey(index))) {
      newKeys.add(getGroupKey(groups.length));
      groups.push(shift(group));
    }
  }
  for (const edge of diagram.edges) {
    const points = parsePath(edge.path);
    const isBetween =
      points &&
      [points[0], points.at(-1) as Point].every((point) =>
        copied.has(findAttachment(point, items)?.key ?? "")
      );
    if (isBetween) {
      edges.push({
        ...edge,
        id: createId(edge.id, edges),
        path: formatPath(points.map(shift)),
        label: shift(edge.label),
      });
    }
  }
  return { diagram: { ...diagram, nodes, groups, edges }, keys: newKeys };
}

export type Guide = { axis: "x" | "y"; at: number };

const SNAP_DISTANCE = 6;

/** Lines up moving items with the edges and centers of the others */
export function snapToOthers(
  diagram: DiagramData,
  moving: Item[],
  delta: Point
): { delta: Point; guides: Guide[] } {
  const keys = new Set(moving.map(({ key }) => key));
  const others = getItems(diagram).filter(({ key }) => !keys.has(key));
  const guides: Guide[] = [];

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: compares each line with each target
  const snap = (axis: "x" | "y", size: "width" | "height"): number => {
    const start = Math.min(...moving.map(({ rect }) => rect[axis]));
    const end = Math.max(...moving.map(({ rect }) => rect[axis] + rect[size]));
    const lines = [start, (start + end) / 2, end].map(
      (line) => line + delta[axis]
    );
    let best: { distance: number; at: number } | null = null;
    for (const { rect } of others) {
      const targets = [
        rect[axis],
        rect[axis] + rect[size] / 2,
        rect[axis] + rect[size],
      ];
      // Edges line up with edges, and centers with centers
      for (const [index, line] of lines.entries()) {
        for (const [targetIndex, target] of targets.entries()) {
          const distance = target - line;
          if (
            (index === 1) === (targetIndex === 1) &&
            Math.abs(distance) < Math.abs(best?.distance ?? SNAP_DISTANCE)
          ) {
            best = { distance, at: target };
          }
        }
      }
    }
    if (best) {
      guides.push({ axis, at: best.at });
    }
    return delta[axis] + (best?.distance ?? 0);
  };

  return { delta: { x: snap("x", "width"), y: snap("y", "height") }, guides };
}
