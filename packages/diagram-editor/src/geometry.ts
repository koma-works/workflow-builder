export type Point = { x: number; y: number };
export type Rect = Point & { width: number; height: number };
export type Side = "left" | "right" | "top" | "bottom";

/** One end of an arrow, and the box it touches if there is one */
export type RouteEnd = { point: Point; side: Side; rect?: Rect };

const TOKENS = /[a-z]|-?\d*\.?\d+(?:e[+-]?\d+)?/gi;
const UNSUPPORTED = /[^MLHV\d\s,.eE+-]/;
const LETTER = /[A-Z]/;

/** How far an arrow goes straight out of a box before it may turn */
const STUB = 20;

const OUTWARD: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

/** The corners of a path, or null when it has curves or relative commands */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one short loop over the commands
export function parsePath(path: string): Point[] | null {
  if (UNSUPPORTED.test(path)) {
    return null;
  }
  const points: Point[] = [];
  const tokens = path.match(TOKENS) ?? [];
  let command = "";
  let index = 0;
  while (index < tokens.length) {
    if (LETTER.test(tokens[index])) {
      command = tokens[index];
      index += 1;
      // A second M would start another line
      if (command === "M" && points.length > 0) {
        return null;
      }
    }
    const last = points.at(-1);
    const value = Number(tokens[index]);
    if (command === "H" && last) {
      points.push({ x: value, y: last.y });
      index += 1;
    } else if (command === "V" && last) {
      points.push({ x: last.x, y: value });
      index += 1;
    } else if (command === "M" || command === "L") {
      points.push({ x: value, y: Number(tokens[index + 1]) });
      index += 2;
    } else {
      return null;
    }
  }
  const isValid =
    points.length >= 2 &&
    points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));
  return isValid ? points : null;
}

export function formatPath(points: Point[]): string {
  return points
    .map(
      ({ x, y }, index) =>
        `${index === 0 ? "M" : "L"}${Math.round(x)} ${Math.round(y)}`
    )
    .join(" ");
}

/** Drops corners that don't change the line. Keeps at least its two ends. */
export function cleanPoints(points: Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    const last = result.at(-1);
    if (last && last.x === point.x && last.y === point.y) {
      continue;
    }
    const before = result.at(-2);
    if (
      last &&
      before &&
      ((before.x === last.x && last.x === point.x) ||
        (before.y === last.y && last.y === point.y))
    ) {
      result.pop();
    }
    result.push(point);
  }
  return result.length >= 2 ? result : [points[0], points.at(-1) as Point];
}

function moveStart(points: Point[], to: Point): Point[] {
  const [start, next, ...rest] = points;
  const isHorizontal = start.y === next.y;
  const isVertical = start.x === next.x;
  if (rest.length > 0) {
    if (isHorizontal) {
      return [to, { x: next.x, y: to.y }, ...rest];
    }
    return [to, isVertical ? { x: to.x, y: next.y } : next, ...rest];
  }
  // A straight arrow gets a step in the middle
  if (isHorizontal && to.y !== next.y) {
    const x = Math.round((to.x + next.x) / 2);
    return [to, { x, y: to.y }, { x, y: next.y }, next];
  }
  if (isVertical && to.x !== next.x) {
    const y = Math.round((to.y + next.y) / 2);
    return [to, { x: to.x, y }, { x: next.x, y }, next];
  }
  return [to, next];
}

/** Moves the ends of an arrow and keeps its corners square */
export function moveEnds(points: Point[], start: Point, end: Point): Point[] {
  const from = points[0];
  const last = points.at(-1) as Point;
  const dx = start.x - from.x;
  const dy = start.y - from.y;
  if (end.x - last.x === dx && end.y - last.y === dy) {
    return points.map(({ x, y }) => ({ x: x + dx, y: y + dy }));
  }
  let result = points;
  if (dx !== 0 || dy !== 0) {
    result = moveStart(result, start);
  }
  if (end.x !== last.x || end.y !== last.y) {
    result = moveStart([...result].reverse(), end).reverse();
  }
  return result;
}

/** Whether the line leaves the box on the given side instead of crossing it */
export function leavesOutward(point: Point, next: Point, side: Side): boolean {
  const { x, y } = OUTWARD[side];
  return (next.x - point.x) * x + (next.y - point.y) * y > 0;
}

function crosses(a: Point, b: Point, rect: Rect): boolean {
  return (
    Math.max(a.x, b.x) > rect.x &&
    Math.min(a.x, b.x) < rect.x + rect.width &&
    Math.max(a.y, b.y) > rect.y &&
    Math.min(a.y, b.y) < rect.y + rect.height
  );
}

function getCost(points: Point[], rects: Rect[], others: Rect[]): number {
  let cost = 0;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    cost += Math.abs(b.x - a.x) + Math.abs(b.y - a.y) + 40;
    cost += rects.filter((rect) => crosses(a, b, rect)).length * 100_000;
    // Behind another box is worse than a detour
    cost += others.filter((rect) => crosses(a, b, rect)).length * 5000;
    const before = points[index - 2];
    if (before) {
      const turn =
        (a.x - before.x) * (b.x - a.x) + (a.y - before.y) * (b.y - a.y);
      // The line would double back over itself
      cost += turn < 0 ? 100_000 : 0;
    }
  }
  return cost;
}

function dropRepeats(points: Point[]): Point[] {
  return points.filter(
    (point, index) =>
      index === 0 ||
      point.x !== points[index - 1].x ||
      point.y !== points[index - 1].y
  );
}

/** The path with the fewest corners, for ends that point at each other */
function getDirectPath(from: RouteEnd, to: RouteEnd): Point[] | null {
  const a = from.point;
  const b = to.point;
  const isFacing =
    leavesOutward(a, b, from.side) && leavesOutward(b, a, to.side);
  if (!isFacing) {
    return null;
  }
  const isSideways = OUTWARD[from.side].x !== 0;
  if (isSideways !== (OUTWARD[to.side].x !== 0)) {
    return [a, isSideways ? { x: b.x, y: a.y } : { x: a.x, y: b.y }, b];
  }
  const x = Math.round((a.x + b.x) / 2);
  const y = Math.round((a.y + b.y) / 2);
  return isSideways
    ? [a, { x, y: a.y }, { x, y: b.y }, b]
    : [a, { x: a.x, y }, { x: b.x, y }, b];
}

/** Finds a square path between two ends that goes around boxes if it can */
export function route(
  from: RouteEnd,
  to: RouteEnd,
  others: Rect[] = []
): Point[] {
  const a = from.point;
  const b = to.point;
  const a1 = {
    x: a.x + OUTWARD[from.side].x * STUB,
    y: a.y + OUTWARD[from.side].y * STUB,
  };
  const b1 = {
    x: b.x + OUTWARD[to.side].x * STUB,
    y: b.y + OUTWARD[to.side].y * STUB,
  };
  const rects = [from.rect, to.rect].filter((rect) => rect !== undefined);
  const xs = [a1.x, b1.x];
  const ys = [a1.y, b1.y];
  for (const rect of [...rects, ...others]) {
    xs.push(rect.x - STUB, rect.x + rect.width + STUB);
    ys.push(rect.y - STUB, rect.y + rect.height + STUB);
  }
  const middleX = Math.round((a.x + b.x) / 2);
  const middleY = Math.round((a.y + b.y) / 2);

  const candidates: Point[][] = [
    // Across the middle first, it wins when others are just as short
    ...[middleX, ...xs].map((x) => [
      { x, y: a1.y },
      { x, y: b1.y },
    ]),
    ...[middleY, ...ys].map((y) => [
      { x: a1.x, y },
      { x: b1.x, y },
    ]),
    ...xs.flatMap((x) =>
      ys.flatMap((y) => [
        [
          { x, y: a1.y },
          { x, y },
          { x: b1.x, y },
        ],
        [
          { x: a1.x, y },
          { x, y },
          { x, y: b1.y },
        ],
      ])
    ),
  ];

  // Boxes that face each other may be too close for two stubs
  let best = getDirectPath(from, to);
  let bestCost = best ? getCost(best, rects, others) : Number.POSITIVE_INFINITY;
  for (const middle of candidates) {
    const points = dropRepeats([a, a1, ...middle, b1, b]);
    const cost = getCost(points, rects, others);
    if (cost < bestCost) {
      best = points;
      bestCost = cost;
    }
  }
  return cleanPoints(best ?? [a, b]);
}

/** The middle of a side of a box */
export function getSideCenter(rect: Rect, side: Side): Point {
  const x = Math.round(rect.x + rect.width / 2);
  const y = Math.round(rect.y + rect.height / 2);
  switch (side) {
    case "left":
      return { x: rect.x, y };
    case "right":
      return { x: rect.x + rect.width, y };
    case "top":
      return { x, y: rect.y };
    default:
      return { x, y: rect.y + rect.height };
  }
}

/** How far a point is outside each side, and whether it is next to it */
export function getNearestSide(
  point: Point,
  rect: Rect
): { side: Side; distance: number; isBeside: boolean } {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  const isInX = point.x >= rect.x - 1 && point.x <= right + 1;
  const isInY = point.y >= rect.y - 1 && point.y <= bottom + 1;
  const sides: { side: Side; distance: number; isBeside: boolean }[] = [
    { side: "left", distance: rect.x - point.x, isBeside: isInY },
    { side: "right", distance: point.x - right, isBeside: isInY },
    { side: "top", distance: rect.y - point.y, isBeside: isInX },
    { side: "bottom", distance: point.y - bottom, isBeside: isInX },
  ];
  sides.sort(
    (a, b) =>
      Number(b.isBeside) - Number(a.isBeside) ||
      Math.abs(a.distance) - Math.abs(b.distance)
  );
  return sides[0];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** The point on the border of a box that is closest to the pointer */
export function snapToBorder(point: Point, rect: Rect): RouteEnd {
  const { side } = getNearestSide(point, rect);
  const center = getSideCenter(rect, side);
  // The middle of a side is easy to hit, elsewhere stay off the corners
  const snap = (value: number, middle: number, start: number, size: number) =>
    Math.abs(value - middle) < 8
      ? middle
      : Math.round(clamp(value, start + 10, start + size - 10));
  const isSideways = side === "left" || side === "right";
  return {
    side,
    rect,
    point: isSideways
      ? { x: center.x, y: snap(point.y, center.y, rect.y, rect.height) }
      : { x: snap(point.x, center.x, rect.x, rect.width), y: center.y },
  };
}

function mapValue(
  value: number,
  start: number,
  size: number,
  newStart: number,
  newSize: number
): number {
  if (value <= start) {
    return newStart + value - start;
  }
  if (value >= start + size) {
    return newStart + newSize + value - start - size;
  }
  return Math.round(newStart + ((value - start) / size) * newSize);
}

/** Where a point on the border of a box goes when the box changes */
export function mapPoint(point: Point, from: Rect, to: Rect): Point {
  return {
    x: mapValue(point.x, from.x, from.width, to.x, to.width),
    y: mapValue(point.y, from.y, from.height, to.y, to.height),
  };
}

function nearestOnSegment(point: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : clamp(
          ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared,
          0,
          1
        );
  const near = { x: a.x + dx * t, y: a.y + dy * t };
  return {
    t,
    near,
    distance: Math.hypot(point.x - near.x, point.y - near.y),
  };
}

function getLongestSegment(points: Point[]): number {
  let longest = 0;
  let longestLength = -1;
  for (let index = 0; index < points.length - 1; index += 1) {
    const length = Math.hypot(
      points[index + 1].x - points[index].x,
      points[index + 1].y - points[index].y
    );
    if (length > longestLength) {
      longest = index;
      longestLength = length;
    }
  }
  return longest;
}

/** Where a new label goes: above the longest part of the arrow */
export function getLabelPosition(points: Point[]): Point {
  const index = getLongestSegment(points);
  const a = points[index];
  const b = points[index + 1];
  const isVertical = a.x === b.x;
  return {
    x: Math.round((a.x + b.x) / 2) + (isVertical ? 26 : 0),
    y: Math.round((a.y + b.y) / 2) + (isVertical ? 4 : -11),
  };
}

/** Keeps a label at the same place along its arrow when the arrow changes */
export function moveLabel(label: Point, from: Point[], to: Point[]): Point {
  if (from.length !== to.length) {
    return getLabelPosition(to);
  }
  let best = { ...nearestOnSegment(label, from[0], from[1]), index: 0 };
  for (let index = 1; index < from.length - 1; index += 1) {
    const candidate = nearestOnSegment(label, from[index], from[index + 1]);
    if (candidate.distance < best.distance) {
      best = { ...candidate, index };
    }
  }
  const a = to[best.index];
  const b = to[best.index + 1];
  return {
    x: Math.round(a.x + (b.x - a.x) * best.t + label.x - best.near.x),
    y: Math.round(a.y + (b.y - a.y) * best.t + label.y - best.near.y),
  };
}

/** Moves one part of an arrow sideways. Both its corners move along. */
export function moveSegment(
  points: Point[],
  index: number,
  delta: Point
): Point[] {
  const a = points[index];
  const b = points[index + 1];
  const shift =
    a.y === b.y
      ? { x: 0, y: Math.round(delta.y) }
      : { x: a.x === b.x ? Math.round(delta.x) : 0, y: 0 };
  return points.map((point, at) =>
    at === index || at === index + 1
      ? {
          x: Math.max(0, point.x + shift.x),
          y: Math.max(0, point.y + shift.y),
        }
      : point
  );
}

/** Adds a step to the longest part, so the arrow can go around something */
export function addBend(points: Point[]): Point[] {
  const index = getLongestSegment(points);
  const a = points[index];
  const b = points[index + 1];
  const at = (part: number): Point => ({
    x: Math.round(a.x + (b.x - a.x) * part),
    y: Math.round(a.y + (b.y - a.y) * part),
  });
  const offset =
    a.y === b.y
      ? { x: 0, y: a.y >= 30 ? -30 : 30 }
      : { x: a.x >= 30 ? -30 : 30, y: 0 };
  const first = at(0.3);
  const second = at(0.7);
  return [
    ...points.slice(0, index + 1),
    first,
    { x: first.x + offset.x, y: first.y + offset.y },
    { x: second.x + offset.x, y: second.y + offset.y },
    second,
    ...points.slice(index + 1),
  ];
}
