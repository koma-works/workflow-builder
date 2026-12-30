export type Tone = 'neutral' | 'blue' | 'green' | 'purple' | 'amber';

export interface DiagramLegendItem {
  kind: string;
  label: string;
  tone?: Tone;
  dashed?: boolean;
}

export interface DiagramGroup {
  label: string;
  tone: Tone;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DiagramNode {
  id: string;
  title: string;
  subtitle?: string;
  note?: string;
  description?: string;
  footnote?: string;
  stacked?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DiagramEdge {
  id: string;
  path: string;
  tone?: Tone;
  dashed?: boolean;
  bidirectional?: boolean;
  label?: {
    text: string;
    x: number;
    y: number;
    tone?: Tone;
  };
}

export interface ArchitectureDiagram {
  title?: string;
  width?: number;
  height?: number;
  legend?: DiagramLegendItem[];
  groups?: DiagramGroup[];
  nodes?: DiagramNode[];
  edges?: DiagramEdge[];
}

interface Point {
  x: number;
  y: number;
}

interface Rect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const TONE_PALETTE: Record<Tone, { stroke: string; fill: string }> = {
  neutral: { stroke: '#64748b', fill: '#f8fafc' },
  blue:    { stroke: '#3b82f6', fill: '#eff6ff' },
  green:   { stroke: '#22c55e', fill: '#f0fdf4' },
  purple:  { stroke: '#a855f7', fill: '#faf5ff' },
  amber:   { stroke: '#f59e0b', fill: '#fffbeb' },
};

const escapeHtml = (str = ''): string =>
  str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Extract the first (M) and last (L/etc.) coordinates from an SVG path string */
const getPathEndpoints = (path: string): [Point, Point] | null => {
  const nums = path.match(/-?\d+(?:\.\d+)?/g)?.map(Number);
  if (!nums || nums.length < 4) return null;
  return [
    { x: nums[0], y: nums[1] },
    { x: nums[nums.length - 2], y: nums[nums.length - 1] },
  ];
};

/** Shortest distance from a point to a rectangle (0 if inside or on edge) */
const distanceToRect = (p: Point, r: Rect): number => {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.width));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.height));
  return Math.hypot(dx, dy);
};

/** Resolve an endpoint coordinate to the closest node, falling back to a group border */
const resolveEndpoint = (
  pt: Point,
  nodes: DiagramNode[],
  groups: Rect[]
): string | null => {
  const NODE_SNAP_PX = 16;

  let bestNode: { id: string; dist: number } | null = null;
  for (const n of nodes) {
    const dist = distanceToRect(pt, n);
    if (!bestNode || dist < bestNode.dist) {
      bestNode = { id: n.id, dist };
    }
  }
  if (bestNode && bestNode.dist <= NODE_SNAP_PX) {
    return bestNode.id;
  }

  // Fallback: edge attaches directly to a group container (e.g. bitbucket-to-report)
  let bestGroup: { id: string; dist: number } | null = null;
  for (const g of groups) {
    const dist = distanceToRect(pt, g);
    if (!bestGroup || dist < bestGroup.dist) {
      bestGroup = { id: g.id, dist };
    }
  }
  return bestGroup?.id ?? bestNode?.id ?? null;
};

const formatNode = (node: DiagramNode): string => {
  const parts: string[] = [`<b>${escapeHtml(node.title)}</b>`];
  if (node.subtitle) parts.push(escapeHtml(node.subtitle));
  if (node.note) parts.push(`<i>${escapeHtml(node.note)}</i>`);
  const label = `"${parts.join('<br/>')}"`;

  // Use double-border subroutine shape for "stacked": true nodes
  return node.stacked ? `${node.id}[[${label}]]` : `${node.id}[${label}]`;
};

const formatArrow = (edge: DiagramEdge): string => {
  if (edge.bidirectional) return edge.dashed ? '<-.->' : '<-->';
  return edge.dashed ? '-.->' : '-->';
};

/**
 * Converts the architecture JSON format into a Mermaid flowchart string.
 */
export function jsonToMermaid(data: ArchitectureDiagram): string {
  const lines: string[] = [];
  const allNodes = data.nodes ?? [];

  if (data.title) {
    lines.push('---', `title: ${data.title}`, '---');
  }
  lines.push('flowchart LR');

  // 1. Group nodes into their enclosing subgraph by center point
  const groupBuckets: Array<{ id: string; group: DiagramGroup; nodes: DiagramNode[] }> =
    (data.groups ?? []).map((group, i) => ({
      id: `g_${i}`,
      group,
      nodes: [],
    }));
  const groupRects: Rect[] = groupBuckets.map(({ id, group }) => ({ id, ...group }));
  const ungroupedNodes: DiagramNode[] = [];

  for (const node of allNodes) {
    const cx = node.x + node.width / 2;
    const cy = node.y + node.height / 2;

    const bucket = groupBuckets.find(
      ({ group: g }) =>
        cx >= g.x && cx <= g.x + g.width && cy >= g.y && cy <= g.y + g.height
    );

    if (bucket) {
      bucket.nodes.push(node);
    } else {
      ungroupedNodes.push(node);
    }
  }

  // 2. Render subgraphs & nodes
  for (const { id, group, nodes } of groupBuckets) {
    lines.push(`    subgraph ${id}["${escapeHtml(group.label)}"]`);
    for (const node of nodes) {
      lines.push(`        ${formatNode(node)}`);
    }
    lines.push('    end');
  }

  for (const node of ungroupedNodes) {
    lines.push(`    ${formatNode(node)}`);
  }

  lines.push('');

  // 3. Render edges using SVG path coordinates to match real node/group IDs
  const edgesByTone: Partial<Record<Tone, number[]>> = {};
  let edgeIndex = 0;

  for (const edge of data.edges ?? []) {
    let from: string | null = null;
    let to: string | null = null;

    const endpoints = getPathEndpoints(edge.path);
    if (endpoints) {
      from = resolveEndpoint(endpoints[0], allNodes, groupRects);
      to = resolveEndpoint(endpoints[1], allNodes, groupRects);
    } else {
      // Fallback to id parsing if path is missing
      const [idFrom, idTo] = edge.id.split('-to-');
      from = idFrom || null;
      to = idTo || null;
    }

    if (!from || !to) continue;

    const arrow = formatArrow(edge);
    const label = edge.label?.text ? `|"${escapeHtml(edge.label.text)}"|` : '';
    lines.push(`    ${from} ${arrow}${label} ${to}`);

    const tone: Tone = edge.tone ?? edge.label?.tone ?? 'neutral';
    (edgesByTone[tone] ??= []).push(edgeIndex++);
  }

  lines.push('');

  // 4. Style subgraphs
  for (const { id, group } of groupBuckets) {
    const palette = TONE_PALETTE[group.tone] ?? TONE_PALETTE.neutral;
    lines.push(`    style ${id} fill:${palette.fill},stroke:${palette.stroke},stroke-width:2px`);
  }

  // 5. Style edges by tone
  for (const [tone, indices] of Object.entries(edgesByTone) as [Tone, number[]][]) {
    const palette = TONE_PALETTE[tone] ?? TONE_PALETTE.neutral;
    lines.push(`    linkStyle ${indices.join(',')} stroke:${palette.stroke},stroke-width:2px`);
  }

  return lines.join('\n');
}