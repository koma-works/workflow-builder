/**
 * Draws a diagram from an outline that only says what there is and what is
 * connected. For outlines written by a model or a script. No React here.
 */
import type {
  DiagramData,
  DiagramEdge,
  DiagramLegendItem,
  DiagramNode,
  DiagramTone,
} from "./format";
import { cleanPoints, formatPath, type Point, type Rect } from "./geometry";

export type OutlineNode = Omit<DiagramNode, "x" | "y" | "width" | "height">;

export type OutlineConnection = {
  /** IDs of nodes. A connection of an unknown node is left out. */
  from: string;
  to: string;
  label: string;
  tone: DiagramTone;
  dashed?: boolean;
  bidirectional?: boolean;
};

export type DiagramOutline = {
  title: string;
  groups: { label: string; tone: DiagramTone; nodes: OutlineNode[] }[];
  connections: OutlineConnection[];
  legend: DiagramLegendItem[];
};

const MARGIN = 24;
const MAX_COLUMNS = 5;
const NODE_HEIGHT = 72;
const MIN_NODE_WIDTH = 180;
const MAX_NODE_WIDTH = 264;
const TEXT_PADDING = 26;
/** Between boxes of a group, with room for an arrow and its label */
const NODE_GAP = 44;
const GROUP_GAP = 36;
const GROUP_TOP = 32;
const GROUP_PADDING = 16;
/** What an arrow needs to pass between two groups */
const PASS_HEIGHT = 24;
const LANE_GAP = 16;
/** How far the boxes of a stack stick out */
const STACK = 8;
/** Lines closer than this look like one */
const TOO_CLOSE = 8;
const SWEEPS = 8;

/** Width of a letter, in the monospace fonts of the diagram */
const LETTER = { title: 7.8, subtitle: 6.6, note: 6.3, group: 6.8, label: 6.9 };

type Box = OutlineNode & { width: number; y: number; hasSteps: boolean };

/** What is stacked in a column: a group, or an arrow on its way through */
type Item = { group: number | null; boxes: Box[]; height: number; y: number };

/** Where an arrow touches a box, or passes through a column */
type Stop = {
  column: number;
  item: Item;
  box: Box | null;
  /** The only arrow on its side of the box, so it can move along the side */
  isAlone: boolean;
  y: number;
};

type Link = OutlineConnection & {
  /** From left to right, whatever the direction of the arrow */
  stops: Stop[];
  isReversed: boolean;
  kind: "across" | "step" | "loop";
};

/** The part of an arrow between two columns, with the place where it turns */
type Turn = { link: Link; left: number; right: number; isLoop: boolean };

function shorten(text: string, letter: number, width: number): string {
  const max = Math.floor(width / letter);
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** Drops empty groups and connections that go nowhere, and repeated IDs */
function clean(outline: DiagramOutline) {
  const ids = new Set<string>();
  const groups = outline.groups
    .map((group) => ({
      ...group,
      nodes: group.nodes.filter(({ id }) => {
        const isNew = Boolean(id) && !ids.has(id);
        ids.add(id);
        return isNew;
      }),
    }))
    .filter(({ nodes }) => nodes.length > 0);
  const pairs = new Set<string>();
  const connections = outline.connections.filter(({ from, to }) => {
    const pair = JSON.stringify([from, to]);
    const isNew =
      from !== to && ids.has(from) && ids.has(to) && !pairs.has(pair);
    pairs.add(pair);
    return isNew;
  });
  return { groups, connections };
}

/** Which groups lead to which, without the arrows that close a circle */
function getNextGroups(count: number, pairs: [number, number][]): number[][] {
  const all = Array.from({ length: count }, (_, from) => [
    ...new Set(pairs.filter((pair) => pair[0] === from).map(([, to]) => to)),
  ]);
  const next: number[][] = all.map(() => []);
  const state = new Map<number, "open" | "done">();
  const visit = (group: number) => {
    state.set(group, "open");
    for (const to of all[group]) {
      if (state.get(to) !== "open") {
        next[group].push(to);
        if (!state.has(to)) {
          visit(to);
        }
      }
    }
    state.set(group, "done");
  };
  // Start where nothing comes in, then with what is left in the given order
  const hasIncoming = new Set(pairs.map(([, to]) => to));
  const order = all.map((_, group) => group);
  for (const group of [
    ...order.filter((index) => !hasIncoming.has(index)),
    ...order,
  ]) {
    if (!state.has(group)) {
      visit(group);
    }
  }
  return next;
}

/** The column of each group: to the right of everything that leads to it */
function getColumns(count: number, pairs: [number, number][]): number[] {
  const next = getNextGroups(count, pairs);
  const columns = new Array<number>(count).fill(0);
  // Without circles, a path is never longer than the number of groups
  for (let round = 0; round < count; round += 1) {
    for (const [from, targets] of next.entries()) {
      for (const to of targets) {
        columns[to] = Math.max(columns[to], columns[from] + 1);
      }
    }
  }
  // A group that only starts things goes next to the first of them
  const incoming = new Set(next.flat());
  for (const [group, targets] of next.entries()) {
    if (targets.length > 0 && !incoming.has(group)) {
      columns[group] = Math.min(...targets.map((to) => columns[to])) - 1;
    }
  }
  const last = Math.max(...columns);
  const squeezed = columns.map((column) =>
    last < MAX_COLUMNS
      ? column
      : Math.round((column * (MAX_COLUMNS - 1)) / last)
  );
  const used = [...new Set(squeezed)].sort((a, b) => a - b);
  return squeezed.map((column) => used.indexOf(column));
}

function stackBoxes(item: Item) {
  for (const [index, box] of item.boxes.entries()) {
    box.y = item.y + GROUP_TOP + index * (NODE_HEIGHT + NODE_GAP);
  }
}

const getHeight = (items: Item[]) =>
  items.reduce((sum, { height }) => sum + height, 0) +
  (items.length - 1) * GROUP_GAP;

/** Stacks the items of every column, in the middle of the page */
function stack(columns: Item[][]) {
  const pageHeight = Math.max(...columns.map(getHeight));
  for (const items of columns) {
    let y = MARGIN + Math.round((pageHeight - getHeight(items)) / 2);
    for (const item of items) {
      item.y = y;
      stackBoxes(item);
      y += item.height + GROUP_GAP;
    }
  }
}

const getMiddle = ({ item, box }: Stop) =>
  box ? box.y + NODE_HEIGHT / 2 : item.y + item.height / 2;

/** Pairs of stops that a part of an arrow connects */
function getSpans(links: Link[]): [Stop, Stop][] {
  return links
    .filter(({ kind }) => kind === "across")
    .flatMap(({ stops }) =>
      stops.slice(1).map((stop, index): [Stop, Stop] => [stops[index], stop])
    );
}

/** How tangled the arrows are */
function getTangle(spans: [Stop, Stop][]): number {
  let cost = 0;
  for (const [index, [a, b]] of spans.entries()) {
    cost += Math.abs(getMiddle(a) - getMiddle(b));
    for (const [c, d] of spans.slice(0, index)) {
      const isCrossing =
        a.column === c.column &&
        (getMiddle(a) - getMiddle(c)) * (getMiddle(b) - getMiddle(d)) < 0;
      cost += isCrossing ? 400 : 0;
    }
  }
  return cost;
}

function average(values: number[]): number | undefined {
  return values.length > 0
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : undefined;
}

function sortBy<T>(items: T[], getPlace: (item: T) => number) {
  const places = new Map(items.map((item) => [item, getPlace(item)]));
  items.sort((a, b) => (places.get(a) ?? 0) - (places.get(b) ?? 0));
}

/** Orders each column by where its arrows come from, and keeps the best try */
function untangle(columns: Item[][], links: Link[]) {
  const spans = getSpans(links);
  const ends = spans.flatMap(([a, b]) => [
    { stop: a, other: b },
    { stop: b, other: a },
  ]);
  const pull = (matches: (stop: Stop) => boolean, side: number) =>
    average(
      ends
        .filter(
          ({ stop, other }) =>
            matches(stop) && (other.column - stop.column) * side >= 0
        )
        .map(({ other }) => getMiddle(other))
    );
  const remember = () =>
    columns.map((items) =>
      items.map((item) => ({ item, boxes: [...item.boxes] }))
    );

  let best = remember();
  let bestCost = getTangle(spans);
  for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
    // To the right looking left, then back, and at both sides in the end
    const side = sweep >= SWEEPS - 2 ? 0 : [-1, 1][sweep % 2];
    const order = side === 1 ? [...columns].reverse() : columns;
    for (const items of order) {
      sortBy(
        items,
        (item) =>
          pull((stop) => stop.item === item, side) ?? item.y + item.height / 2
      );
      // Boxes that follow each other stay in their order
      for (const { boxes } of items.filter(
        (item) => !item.boxes.some(({ hasSteps }) => hasSteps)
      )) {
        sortBy(
          boxes,
          (box) =>
            pull((stop) => stop.box === box, side) ?? box.y + NODE_HEIGHT / 2
        );
      }
      stack(columns);
    }
    const cost = getTangle(spans);
    if (cost < bestCost) {
      best = remember();
      bestCost = cost;
    }
  }
  for (const [index, items] of best.entries()) {
    columns[index] = items.map(({ item, boxes }) => {
      item.boxes = boxes;
      return item;
    });
  }
  stack(columns);
}

/** Spreads the arrows along the sides of the boxes they touch */
function placeStops(links: Link[]) {
  const sides = new Map<string, { stop: Stop; towards: number }[]>();
  const add = (side: string, stop: Stop, other: Stop) => {
    if (!stop.box) {
      stop.y = getMiddle(stop);
      return;
    }
    const key = JSON.stringify([stop.box.id, side]);
    sides.set(key, [
      ...(sides.get(key) ?? []),
      { stop, towards: getMiddle(other) },
    ]);
  };
  for (const { stops, kind } of links) {
    const last = stops.length - 1;
    if (kind === "step") {
      continue;
    }
    add("right", stops[0], stops[1]);
    for (const stop of stops.slice(1, last)) {
      stop.y = getMiddle(stop);
    }
    add(kind === "loop" ? "right" : "left", stops[last], stops[last - 1]);
  }
  for (const entries of sides.values()) {
    entries.sort((a, b) => a.towards - b.towards);
    for (const [index, { stop }] of entries.entries()) {
      stop.isAlone = entries.length === 1;
      stop.y =
        (stop.box?.y ?? 0) +
        Math.round((NODE_HEIGHT * (index + 1)) / (entries.length + 1));
    }
  }
  straighten(links);
}

/** Moves an end that is alone on its side, when that makes the line straight */
function straighten(links: Link[]) {
  const canMove = ({ box, isAlone }: Stop, y: number) =>
    box !== null && isAlone && y >= box.y + 12 && y <= box.y + NODE_HEIGHT - 12;
  for (const [a, b] of getSpans(links)) {
    if (canMove(a, b.y)) {
      a.y = b.y;
    } else if (canMove(b, a.y)) {
      b.y = a.y;
    }
  }
}

const isBetween = (value: number, a: number, b: number) =>
  value > Math.min(a, b) && value < Math.max(a, b);

/** What it costs when `a` turns to the left of `b` */
function getTurnCost(a: Turn, b: Turn): number {
  let cost = 0;
  const leftOfB = b.isLoop ? [b.left, b.right] : [b.left];
  for (const y of leftOfB) {
    cost += isBetween(y, a.left, a.right) ? 1 : 0;
  }
  if (!a.isLoop) {
    cost += isBetween(a.right, b.left, b.right) ? 1 : 0;
    // The two would run on top of each other
    cost += leftOfB.some((y) => Math.abs(y - a.right) < TOO_CLOSE) ? 50 : 0;
  }
  return cost;
}

/** Moves each turn to its best place in the row, so that few arrows cross */
function orderTurns(turns: Turn[]) {
  let hasChanged = true;
  for (let round = 0; hasChanged && round < turns.length; round += 1) {
    hasChanged = false;
    for (const turn of [...turns]) {
      const from = turns.indexOf(turn);
      const others = turns.filter((other) => other !== turn);
      // The cost of each place, from the first one to behind the last
      let cost = others.reduce(
        (sum, other) => sum + getTurnCost(turn, other),
        0
      );
      const costs = [cost];
      for (const other of others) {
        cost += getTurnCost(other, turn) - getTurnCost(turn, other);
        costs.push(cost);
      }
      const lowest = Math.min(...costs);
      if (lowest < costs[from]) {
        turns.splice(from, 1);
        turns.splice(costs.indexOf(lowest), 0, turn);
        hasChanged = true;
      }
    }
  }
}

/** The turns after each column. A straight line doesn't turn. */
function getTurns(links: Link[], columnCount: number): Turn[][] {
  const turns: Turn[][] = Array.from({ length: columnCount }, () => []);
  for (const link of links) {
    const { stops, kind } = link;
    if (kind === "loop") {
      const [first, last] = stops;
      turns[first.column].push({
        link,
        left: first.y,
        right: last.y,
        isLoop: true,
      });
    }
    if (kind === "across") {
      for (const [index, stop] of stops.slice(1).entries()) {
        const { column, y } = stops[index];
        if (y !== stop.y) {
          turns[column].push({ link, left: y, right: stop.y, isLoop: false });
        }
      }
    }
  }
  for (const list of turns) {
    orderTurns(list);
  }
  return turns;
}

const getLabelWidth = (text: string) => text.length * LETTER.label;

/** Leaves room between columns for the turns and for the labels */
function placeColumns(widths: number[], links: Link[], turns: Turn[][]) {
  let x = MARGIN;
  return widths.map((width, column) => {
    const label = Math.max(
      0,
      ...links
        .filter(({ stops, kind }) => {
          const first = stops[0].column;
          return kind === "loop"
            ? first === column
            : first <= column && (stops.at(-1)?.column ?? 0) > column;
        })
        .map((link) => getLabelWidth(link.label))
    );
    const lanes = turns[column].length * LANE_GAP;
    const isLast = column === widths.length - 1;
    const gap = isLast && lanes === 0 ? 0 : Math.max(64, label + 24 + lanes);
    const place = { x, width, gap, end: x + width };
    x += width + gap;
    return place;
  });
}

type ColumnPlace = ReturnType<typeof placeColumns>[number];

function getSide(box: Box, column: ColumnPlace, side: "left" | "right") {
  return side === "left"
    ? column.x + GROUP_PADDING
    : column.x + GROUP_PADDING + box.width + (box.stacked ? STACK : 0);
}

/** An arrow from a box to the one below it, or back */
function getStepPoints(link: Link, links: Link[], places: ColumnPlace[]) {
  const [upper, lower] = link.stops;
  const { box: top } = upper;
  const { box: bottom } = lower;
  if (!(top && bottom)) {
    return [];
  }
  const same = links.filter(
    ({ kind, stops }) => kind === "step" && stops[0].box === top
  );
  const offset = (same.indexOf(link) - (same.length - 1) / 2) * 60;
  const x = Math.round(
    places[upper.column].x + GROUP_PADDING + top.width / 2 + offset
  );
  return [
    { x, y: top.y + NODE_HEIGHT + (top.stacked ? STACK : 0) },
    { x, y: bottom.y },
  ];
}

function getPoints(
  link: Link,
  links: Link[],
  turns: Turn[][],
  places: ColumnPlace[]
): Point[] {
  const { stops, kind } = link;
  const first = stops[0];
  const last = stops.at(-1) as Stop;
  if (kind === "step") {
    return getStepPoints(link, links, places);
  }
  const getTurnX = (column: number) => {
    const { end, gap } = places[column];
    const index = turns[column].findIndex((turn) => turn.link === link);
    const start = end + (gap - (turns[column].length - 1) * LANE_GAP) / 2;
    return Math.round(start + index * LANE_GAP);
  };
  const points = [
    { x: getSide(first.box as Box, places[first.column], "right"), y: first.y },
  ];
  for (const [index, stop] of stops.slice(1).entries()) {
    const before = stops[index];
    if (before.y !== stop.y) {
      const x = getTurnX(before.column);
      points.push({ x, y: before.y }, { x, y: stop.y });
    }
  }
  const side = kind === "loop" ? "right" : "left";
  points.push({
    x: getSide(last.box as Box, places[last.column], side),
    y: last.y,
  });
  return cleanPoints(points);
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

function getLines(points: Point[]): Rect[] {
  return points.slice(1).map((point, index) => ({
    x: Math.min(point.x, points[index].x),
    y: Math.min(point.y, points[index].y),
    width: Math.abs(point.x - points[index].x) || 1,
    height: Math.abs(point.y - points[index].y) || 1,
  }));
}

/** Places along the arrow: above its flat parts, and on its upright ones */
function getLabelSpots(points: Point[]): Point[] {
  return points.slice(1).flatMap((b, index) => {
    const a = points[index];
    return [0.5, 0.35, 0.65, 0.2, 0.8].map((part) => {
      const x = Math.round(a.x + (b.x - a.x) * part);
      const y = Math.round(a.y + (b.y - a.y) * part);
      return a.y === b.y ? { x, y: y - 7 } : { x, y: y + 4 };
    });
  });
}

/** Puts each label where it covers as little as possible */
function placeLabels(
  arrows: { label: string; points: Point[] }[],
  boxes: Rect[],
  titles: Rect[],
  page: { width: number; height: number }
): Point[] {
  const placed: Rect[] = [];
  const lines = arrows.map(({ points }) => getLines(points));
  return arrows.map(({ label, points }, index) => {
    const width = getLabelWidth(label);
    const count = (rects: Rect[], rect: Rect) =>
      rects.filter((other) => overlaps(other, rect)).length;
    let best = { spot: points[0], cost: Number.POSITIVE_INFINITY };
    for (const [order, spot] of getLabelSpots(points).entries()) {
      const rect = { x: spot.x - width / 2, y: spot.y - 10, width, height: 14 };
      const isOutside =
        rect.x < 0 ||
        rect.y < 0 ||
        rect.x + width > page.width ||
        rect.y + rect.height > page.height;
      const cost =
        (isOutside ? 5000 : 0) +
        count(boxes, rect) * 1000 +
        count(placed, rect) * 800 +
        count(titles, rect) * 400 +
        count(lines.filter((_, other) => other !== index).flat(), rect) * 60 +
        order;
      if (cost < best.cost) {
        best = { spot, cost };
      }
    }
    placed.push({
      x: best.spot.x - width / 2,
      y: best.spot.y - 10,
      width,
      height: 14,
    });
    return best.spot;
  });
}

function toBoxes(
  nodes: OutlineNode[],
  width: number,
  connections: OutlineConnection[]
): Box[] {
  const ids = new Set(nodes.map(({ id }) => id));
  const inner = connections.filter(
    ({ from, to }) => ids.has(from) && ids.has(to)
  );
  const room = width - TEXT_PADDING;
  return nodes.map((node) => ({
    ...node,
    title: shorten(node.title, LETTER.title, room),
    subtitle: shorten(node.subtitle, LETTER.subtitle, room),
    note: shorten(node.note, LETTER.note, room),
    width,
    y: 0,
    hasSteps: inner.some(({ from, to }) => from === node.id || to === node.id),
  }));
}

function getBoxWidth(groups: DiagramOutline["groups"]): number {
  const widths = groups.flatMap(({ label, nodes }) => [
    label.length * LETTER.group,
    ...nodes.flatMap(({ title, subtitle, note }) => [
      title.length * LETTER.title,
      subtitle.length * LETTER.subtitle,
      note.length * LETTER.note,
    ]),
  ]);
  const width = Math.ceil(Math.max(...widths)) + TEXT_PADDING;
  return Math.min(MAX_NODE_WIDTH, Math.max(MIN_NODE_WIDTH, width));
}

/** Works out how each connection goes, and makes room where it passes */
function toLinks(connections: OutlineConnection[], columns: Item[][]): Link[] {
  const homes = new Map<string, Stop>();
  for (const [column, items] of columns.entries()) {
    for (const item of items) {
      for (const box of item.boxes) {
        homes.set(box.id, { column, item, box, isAlone: false, y: 0 });
      }
    }
  }
  return connections.map((connection) => {
    // Each arrow has its own ends
    const from = { ...(homes.get(connection.from) as Stop) };
    const to = { ...(homes.get(connection.to) as Stop) };
    if (from.column === to.column) {
      const { boxes } = from.item;
      const distance =
        boxes.indexOf(to.box as Box) - boxes.indexOf(from.box as Box);
      const isStep = from.item === to.item && Math.abs(distance) === 1;
      const isReversed = isStep && distance < 0;
      return {
        ...connection,
        stops: isReversed ? [to, from] : [from, to],
        isReversed,
        kind: isStep ? "step" : "loop",
      };
    }
    const isReversed = from.column > to.column;
    const [left, right] = isReversed ? [to, from] : [from, to];
    const between: Stop[] = [];
    for (let column = left.column + 1; column < right.column; column += 1) {
      const item = { group: null, boxes: [], height: PASS_HEIGHT, y: 0 };
      columns[column].push(item);
      between.push({ column, item, box: null, isAlone: false, y: 0 });
    }
    return {
      ...connection,
      stops: [left, ...between, right],
      isReversed,
      kind: "across",
    };
  });
}

/**
 * Places everything in an outline: groups in columns from left to right, in
 * the direction of the arrows, and arrows around the boxes.
 */
export function layoutDiagram(outline: DiagramOutline): DiagramData {
  const { groups, connections } = clean(outline);
  if (groups.length === 0) {
    return {
      title: outline.title,
      width: 1200,
      height: 600,
      legend: outline.legend,
      groups: [],
      nodes: [],
      edges: [],
    };
  }

  const groupOf = new Map(
    groups.flatMap(({ nodes }, index) =>
      nodes.map(({ id }): [string, number] => [id, index])
    )
  );
  const pairs = connections
    .map(({ from, to }): [number, number] => [
      groupOf.get(from) ?? 0,
      groupOf.get(to) ?? 0,
    ])
    .filter(([from, to]) => from !== to);
  const columnOf = getColumns(groups.length, pairs);
  const widths: number[] = [];
  const columns: Item[][] = [];
  for (let column = 0; column <= Math.max(...columnOf); column += 1) {
    const width = getBoxWidth(
      groups.filter((_, index) => columnOf[index] === column)
    );
    widths.push(width + 2 * GROUP_PADDING);
    columns.push(
      groups.flatMap(({ nodes }, index) => {
        if (columnOf[index] !== column) {
          return [];
        }
        const height =
          GROUP_TOP +
          nodes.length * (NODE_HEIGHT + NODE_GAP) -
          NODE_GAP +
          GROUP_PADDING +
          STACK;
        const boxes = toBoxes(nodes, width, connections);
        return [{ group: index, boxes, height, y: 0 }];
      })
    );
  }

  const links = toLinks(connections, columns);
  stack(columns);
  untangle(columns, links);
  placeStops(links);
  const turns = getTurns(links, columns.length);
  const places = placeColumns(widths, links, turns);

  const drawnGroups = columns.flatMap((items, column) =>
    items.flatMap(({ group, y, height }) =>
      group === null
        ? []
        : [
            {
              label: shorten(
                groups[group].label,
                LETTER.group,
                widths[column] - 2 * GROUP_PADDING
              ),
              tone: groups[group].tone,
              x: places[column].x,
              y,
              width: widths[column],
              height,
            },
          ]
    )
  );
  const nodes = columns.flatMap((items, column) =>
    items.flatMap(({ boxes }) =>
      boxes.map(({ hasSteps, y, width, ...node }) => ({
        ...node,
        x: places[column].x + GROUP_PADDING,
        y,
        width,
        height: NODE_HEIGHT,
      }))
    )
  );
  const lastPlace = places.at(-1) as ColumnPlace;
  const page = {
    width: Math.ceil(lastPlace.end + lastPlace.gap + MARGIN),
    height: Math.max(...columns.map(getHeight)) + 2 * MARGIN,
  };

  const arrows = links.map((link) => ({
    label: link.label,
    points: getPoints(link, links, turns, places),
  }));
  const labels = placeLabels(
    arrows,
    nodes.map((node) => ({
      ...node,
      width: node.width + (node.stacked ? STACK : 0),
    })),
    drawnGroups.map(({ x, y, label }) => ({
      x: x + 12,
      y: y + 6,
      width: label.length * LETTER.group,
      height: 16,
    })),
    page
  );
  const edges = links.map((link, index): DiagramEdge => {
    const { points } = arrows[index];
    return {
      id: `${link.from}-to-${link.to}`,
      path: formatPath(link.isReversed ? [...points].reverse() : points),
      tone: link.tone,
      ...(link.dashed && { dashed: true }),
      ...(link.bidirectional && { bidirectional: true }),
      label: { text: link.label, ...labels[index] },
    };
  });

  return {
    title: outline.title,
    ...page,
    legend: outline.legend,
    groups: drawnGroups,
    nodes,
    edges,
  };
}
