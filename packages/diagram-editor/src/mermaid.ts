export type Tone = 'neutral' | 'blue' | 'green' | 'purple' | 'amber';

export type DiagramLegendItem = {
  label: string;
  kind: "line";
  tone: Tone;
  dashed?: boolean;
} | {
  label: string;
  kind: "stack";
}

export type DiagramGroup = {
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
  label?: {
    text: string;
    x: number;
    y: number;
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

const formatNode = (node: DiagramNode): string => {
  const parts: string[] = [`<b>${escapeHtml(node.title)}</b>`];
  if (node.subtitle) parts.push(escapeHtml(node.subtitle));
  if (node.note) parts.push(`<i>${escapeHtml(node.note)}</i>`);
  return `${node.id}["${parts.join('<br/>')}"]`;
};

/**
 * Converts the architecture JSON format into a Mermaid flowchart string.
 */
export function jsonToMermaid(data: ArchitectureDiagram): string {
  const lines: string[] = [];

  if (data.title) {
    lines.push('---', `title: ${data.title}`, '---');
  }
  lines.push('flowchart LR');

  // 1. Group nodes into their enclosing subgraph by bounding-box center point
  const groupBuckets: Array<{ id: string; group: DiagramGroup; nodes: DiagramNode[] }> =
    (data.groups ?? []).map((group, i) => ({
      id: `g_${i}`,
      group,
      nodes: [],
    }));
  const ungroupedNodes: DiagramNode[] = [];

  for (const node of data.nodes ?? []) {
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

  // 3. Render edges and track indices by tone for linkStyle
  const edgesByTone: Partial<Record<Tone, number[]>> = {};
  (data.edges ?? []).forEach((edge, index) => {
    const [from, to] = edge.id.split('-to-');
    if (!from || !to) return;

    const arrow = edge.dashed ? '-.->' : '-->';
    const label = edge.label?.text ? `|"${escapeHtml(edge.label.text)}"|` : '';
    lines.push(`    ${from} ${arrow}${label} ${to}`);

    const tone: Tone = edge.tone ?? 'neutral';
    (edgesByTone[tone] ??= []).push(index);
  });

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