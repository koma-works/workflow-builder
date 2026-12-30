# Diagram editor

React components to show and edit architecture diagrams that are stored as JSON. A diagram has boxes, groups around them, arrows and a legend.

- `DiagramViewer` draws a diagram. Selecting a box shows its description.
- `DiagramEditor` edits one on a canvas or as JSON, with undo, preview, import and download.
- `@komaworks/diagram-editor/format` has the types and checks, without React, so servers can use it.

- `@komaworks/diagram-editor/layout` turns a list of boxes and connections into a diagram, also without React.
- `@komaworks/diagram-editor/mermaid` turns a diagram into a Mermaid flowchart, also without React.

The package doesn't save anything and knows nothing about users or permissions. That is up to the app.

## Status

Version 0.1.0 is private and not published. It is used from source inside this repository, and it has only been tested in the workflow builder app. `@komaworks/diagram-editor` is a working name.

## Set up

In this repository, add the package to the app's `package.json` and run `pnpm install`:

```json
"@komaworks/diagram-editor": "workspace:*"
```

The package contains TypeScript, so Next.js has to compile it. In `next.config.ts`:

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@komaworks/diagram-editor"],
};

export default nextConfig;
```

Import the styles once, in the global stylesheet. They include the styles of React Flow:

```css
@import "@komaworks/diagram-editor/styles.css";
```

React 19 is a peer dependency.

## Show a diagram

```tsx
import { type DiagramData, DiagramViewer } from "@komaworks/diagram-editor";

export function Chart({ diagram }: { diagram: DiagramData }) {
  return <DiagramViewer diagram={diagram} />;
}
```

| Prop | Type | |
| --- | --- | --- |
| `diagram` | `DiagramData` | Required |
| `defaultNodeId` | `string` | The box selected at first. Without it, the first box |
| `onClose` | `() => void` | Shows a Close button when set |
| `className` | `string` | Added to the outer element |

## Edit a diagram

```tsx
"use client";

import { type DiagramData, DiagramEditor } from "@komaworks/diagram-editor";

export function EditDiagram({
  id,
  diagram,
  onSave,
}: {
  id: string;
  diagram: DiagramData;
  onSave: (diagram: DiagramData) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100dvh" }}>
      <DiagramEditor
        className="fill"
        initialDiagram={diagram}
        key={id}
        onChange={onSave}
      />
    </div>
  );
}
```

```css
.fill {
  flex: 1;
}
```

| Prop | Type | |
| --- | --- | --- |
| `initialDiagram` | `DiagramData` | Required. Later changes to it are ignored |
| `onChange` | `(diagram: DiagramData) => void` | Required. Gets the whole diagram after each change |
| `className` | `string` | Added to the outer element |

- **Height:** the editor fills the space it gets and has no height of its own. Without one, the canvas is not visible.
- **Another diagram:** give the editor a new `key`. This also clears undo.
- **Saving:** `onChange` runs for each typed letter, but only once for a drag. Wait a moment before you send it to a server.

### Keyboard and mouse

| Action | How |
| --- | --- |
| Draw an arrow | Drag from a dot on a box to a dot on another box |
| Change an arrow | Drag a part of the line, one of its ends, or the label |
| Select several things | Hold Shift and drag |
| Place freely, without lining up | Hold Alt while dragging |
| Move the selection | Arrow keys |
| Duplicate | Cmd or Ctrl + D |
| Delete | Delete or Backspace |
| Undo, redo | Cmd or Ctrl + Z, with Shift to redo |

Dragging a group moves what is inside it. Deleting a group keeps its boxes. Deleting a box or a group also deletes the arrows that touch it.

## The JSON format

```json
{
  "title": "From request to answer",
  "width": 600,
  "height": 160,
  "legend": [{ "label": "Request", "kind": "line", "tone": "blue" }],
  "groups": [
    { "label": "Backend", "tone": "green", "x": 340, "y": 20, "width": 220, "height": 120 }
  ],
  "nodes": [
    {
      "id": "browser",
      "title": "Browser",
      "subtitle": "React app",
      "note": "signed in",
      "x": 20,
      "y": 50,
      "width": 188,
      "height": 72
    },
    {
      "id": "api",
      "title": "API",
      "subtitle": "Route handlers",
      "note": "checks access",
      "x": 356,
      "y": 50,
      "width": 188,
      "height": 72,
      "description": "Shown when the box is selected."
    }
  ],
  "edges": [
    {
      "id": "browser-to-api",
      "path": "M208 86 L356 86",
      "tone": "blue",
      "label": { "text": "fetch", "x": 282, "y": 75 }
    }
  ]
}
```

All positions and sizes share one coordinate system, with 0,0 at the top left. Every list is required but can be empty.

- **Diagram:** `title`, `width` and `height` of the page, `legend`, `groups`, `nodes`, `edges`.
- **Group:** `label`, `tone`, `x`, `y`, `width`, `height`.
- **Node** (a box): `id`, the three lines `title`, `subtitle` and `note`, `x`, `y`, `width`, `height`. Optional: `stacked` draws a pile of boxes, `description` and `footnote` are shown while the box is selected.
- **Edge** (an arrow): `id`, `path`, `tone`, and `label` with `text`, `x`, `y` and an optional `tone`. Optional: `dashed`, and `bidirectional` for an arrowhead at both ends.
- **Legend item:** `label` and `kind`. A `line` also has a `tone` and an optional `dashed`. A `stack` explains the stacked boxes.
- **Tone:** `neutral`, `blue`, `amber`, `green` or `purple`.

Things to know when you write the JSON by hand:

- An arrow has no field for the boxes it connects. It belongs to a box or a group when it ends on its border, less than 4 units away. Then it follows when the box moves.
- `path` is an SVG path. The editor can reshape lines made of `M`, `L`, `H` and `V`. A path with curves is drawn, but doesn't follow its boxes, and its shape can only be changed in the JSON.
- IDs must be unique among the nodes, and among the edges.
- Unknown fields are errors, so that typing mistakes are noticed.
- Each list can have up to 500 items, a text up to 4000 characters, and a number can be up to 20000.

### Check and create diagrams

```ts
import {
  createDiagram,
  formatDiagram,
  parseDiagram,
} from "@komaworks/diagram-editor/format";

export function toJson(body: unknown): string {
  const result = parseDiagram(body);
  if (!result.ok) {
    throw new Error(result.errors.join(". "));
  }
  return formatDiagram(result.diagram);
}

export const empty = createDiagram("New diagram");
```

| Function | |
| --- | --- |
| `parseDiagram(value)` | Checks any value. Returns `{ ok: true, diagram }` or `{ ok: false, errors }` |
| `parseDiagramText(text)` | The same for JSON text |
| `readDiagram(value)` | Returns the diagram or throws. For files that ship with the app |
| `formatDiagram(diagram)` | JSON text with indentation |
| `createDiagram(title)` | An empty diagram |

Always check a diagram that comes from a request or a file before you save or show it.

### Create a diagram without positions

`layoutDiagram(outline)` places everything, for diagrams that a script or a model writes. Groups go in up to 5 columns, in the direction of the arrows, and arrows go around the boxes.

```ts
import { layoutDiagram } from "@komaworks/diagram-editor/layout";

export const diagram = layoutDiagram({
  title: "Web shop",
  legend: [{ kind: "line", label: "Order", tone: "blue" }],
  groups: [
    {
      label: "Browser",
      tone: "neutral",
      nodes: [{ id: "cart", title: "Cart", subtitle: "React", note: "" }],
    },
    {
      label: "Backend",
      tone: "blue",
      nodes: [{ id: "api", title: "Order API", subtitle: "REST", note: "" }],
    },
  ],
  connections: [
    { from: "cart", to: "api", label: "place order", tone: "blue" },
  ],
});
```

Every box is in a group. Text that doesn't fit in a box is cut off. Connections of unknown boxes, repeated IDs and empty groups are left out. Check the result with `parseDiagram` when the outline comes from outside.

## Colors and fonts

Set these CSS variables on `:root` or any parent element. Without them, the package uses its own colors, which follow the `color-scheme` of the page.

| Variable | Used for |
| --- | --- |
| `--diagram-background` | Bars around the diagram, neutral groups, inputs |
| `--diagram-surface` | The page and the boxes |
| `--diagram-canvas` | The area around the page in the editor |
| `--diagram-text`, `--diagram-muted` | Text. Muted is also the neutral tone |
| `--diagram-line` | Borders |
| `--diagram-accent`, `--diagram-accent-soft` | Selection, and the blue tone |
| `--diagram-amber`, `--diagram-green`, `--diagram-purple` | The other tones |
| `--diagram-danger` | Errors, delete, and the lines that show when boxes line up |
| `--diagram-mono` | Font of the diagram and the JSON |
| `--diagram-radius` | Corners |

`app/globals.css` in this repository is an example.

## Before it can be published

- Choose the name, and where to publish it.
- Add a build that writes JavaScript and type declarations, and point `exports` at it.
- Remove `private` from `package.json`, and add `repository`, `files` and a copy of the license.
- Test it in an app without Tailwind and without the `--diagram-*` variables.

## License

Apache-2.0
