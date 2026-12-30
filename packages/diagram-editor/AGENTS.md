# Diagram Editor Package

Instructions for AI agents that change this package. The root `AGENTS.md` applies too, except where this file differs. `README.md` describes the public API and the JSON format.

## Rules

- **No imports from the app.** Nothing from `@/`, no Next.js, no Jotai, no shadcn/ui, no Tailwind classes. The package has to work in another app. This replaces the root rule to use shadcn/ui.
- **No saving, sessions or permissions.** The editor reports changes through `onChange`. The app does the rest, in `components/diagrams/` and `lib/db/diagrams.ts`.
- **`format.ts` and `layout.ts` stay free of React and browser APIs.** API routes, workflow steps and the database schema import them.
- **Ask before you add a dependency.** Users of the package install it too. Today these are `@xyflow/react` and `lucide-react`.
- **Public means exported from `index.ts`, `format.ts` or `layout.ts`.** Changing those exports, the props, the JSON format or a `--diagram-*` variable can break apps and saved diagrams.

## Where things are

- `format.ts`: types, checks, and reading and writing JSON
- `geometry.ts`: points, paths, routes. Knows nothing about diagrams
- `layout.ts`: places boxes and arrows of an outline that has no positions
- `changes.ts`: every change to a diagram, as functions that return a new one
- `shapes.tsx`: boxes, groups, arrows and labels as SVG, used by both the viewer and the editor
- `viewer.tsx`: `DiagramViewer`
- `editor.tsx`: `DiagramEditor`, with the toolbar, shortcuts, import and the three views
- `canvas.tsx`: React Flow, for selecting, dragging, resizing and connecting
- `edge-layer.tsx`: arrows, and dragging their parts, ends and labels
- `properties.tsx`, `fields.tsx`: the panel next to the canvas
- `json-view.tsx`: the JSON text
- `use-history.ts`: the current diagram, undo and redo
- `styles.css`: all styles

## How it works

- **One source of truth.** The `DiagramData` in `use-history.ts` is the state. React Flow nodes are made from it on each render and are never stored.
- **`commit` and `preview`.** `commit(next)` is a step to undo and calls `onChange`. `preview(next)` only shows a drag that isn't finished. Commits in a row with the same `tag` are one step, which is how typing works.
- **`saved` and `diagram`.** During a drag, compute each frame from `saved`, the state before the drag, with the total distance. Building on the previous frame adds a corner to the arrows each time.
- **Keys.** Boxes are `node:<id>` on the canvas, groups are `group:<index>`. A group has no ID, so its key changes when an earlier group is removed.
- **Arrows are not React Flow edges.** They store only a path, and can end on a group or nowhere. `findAttachment` works out which box an end touches. Don't add `source` or `target` to the format without a plan for saved diagrams.
- **Stacked boxes** are 8 units larger to the right and bottom. Use `outline` for what the eye sees and `rect` for the box itself.
- **Curved paths.** `parsePath` returns null for them. Every caller has to handle that.

- **Layout.** `layout.ts` puts groups in columns, orders them so few arrows cross, spreads arrow ends along the sides of the boxes, and gives each arrow its own place to turn between two columns. An arrow that skips a column gets an empty item there, so it never runs behind a box. Letter widths in `LETTER` match the font sizes in `styles.css`.

## Traps

- Layers are ordered by `z-index`: groups 0, arrows 1, boxes 2, labels 3. Set `zIndex` in `toCanvasNodes`, because React Flow writes it inline.
- What is dragged outside React Flow nodes needs the classes `nopan nodrag`, otherwise the canvas moves.
- React Flow turns off pointer events in its viewport. Things that can be clicked have to turn them on again.
- While a resize handle is dragged, React Flow also reports position changes. `isResizing` keeps them from being read as arrow keys.
- The app's `globals.css` sets `.react-flow__handle` with `!important`, so the handle styles here need it too.
- Shortcuts listen on the window. `isForSomethingElse` leaves text fields and dialogs of the app alone.
- Postgres `jsonb` doesn't keep the order of fields. `parseDiagram` puts them back in order.

## Common changes

**Add a field to the format:** add it to the type, to the list of known fields and to the reader in `format.ts`, then to the shape or the viewer, `properties.tsx` and the README. Make it optional, or saved diagrams stop loading. Unknown fields are errors, so older versions reject diagrams that use it.

**Add a tone:** add it to `DIAGRAM_TONES`, to `TONE_NAMES` in `fields.tsx`, and to `styles.css` as a variable and a `.dgm-tone-*` class. Then set the variable in the app's `globals.css`.

**Add a style:** prefix classes with `dgm-` and use the `--dgm-*` variables, which read the public `--diagram-*` ones. Check it in light and dark mode.

## Checks

From the root of the repository:

```bash
pnpm type-check
pnpm check
```

The package has no tests of its own. After a change, open **Diagrams** in the app, edit a copy of a docs chart and try what you changed, including undo. Check **Preview** and the Docs pages too, because they share the shapes. Saving needs the `diagrams` table. `DATABASE_URL` may point at production, so look before you migrate.

`pnpm check` reports `useConsistentTypeDefinitions`, because this repository uses `type` instead of `interface`. Keep `type`, and fix the other findings.
