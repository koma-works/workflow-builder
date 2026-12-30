"use client";

import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import {
  Braces,
  Check,
  Code,
  CopyCheck,
  Download,
  Eye,
  Group,
  PenLine,
  Redo2,
  SquarePlus,
  Undo2,
  Upload,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Canvas } from "./canvas";
import {
  addGroup,
  addNode,
  duplicateItems,
  getItems,
  removeEdge,
  removeItems,
} from "./changes";
import { type DiagramData, formatDiagram, parseDiagramText } from "./format";
import { JsonView } from "./json-view";
import { Properties } from "./properties";
import { NOTHING, type Selection, selectItems } from "./selection";
import { useHistory } from "./use-history";
import { DiagramViewer } from "./viewer";
import { jsonToMermaid } from "./mermaid";
import { Button } from "@/components/ui/button";

const NOT_IN_FILE_NAME = /[^\p{L}\p{N}]+/gu;

const VIEWS = [
  { value: "canvas", label: "Canvas", icon: PenLine },
  { value: "json", label: "JSON", icon: Braces },
  { value: "preview", label: "Preview", icon: Eye },
  { value: "mermaid", label: "Mermaid", icon: Code },
] as const;

type View = (typeof VIEWS)[number]["value"];

function downloadDiagram(diagram: DiagramData) {
  const url = URL.createObjectURL(
    new Blob([formatDiagram(diagram)], { type: "application/json" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${diagram.title.replace(NOT_IN_FILE_NAME, "-").toLowerCase() || "diagram"}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Whether a key press belongs to a text field or something over the editor */
function isForSomethingElse(target: EventTarget | null, editor: HTMLElement) {
  if (!(target instanceof HTMLElement) || target === document.body) {
    return false;
  }
  return (
    !editor.contains(target) ||
    target.isContentEditable ||
    target.closest("input:not([type=checkbox], [type=radio]), textarea") !==
      null
  );
}

function ToolButton({
  label,
  onClick,
  isDisabled = false,
  children,
}: {
  label: string;
  onClick: () => void;
  isDisabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      aria-label={label}
      className="dgm-button dgm-icon-button"
      disabled={isDisabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

export type DiagramEditorProps = {
  /** The diagram to start with. Use a new `key` to load another one. */
  initialDiagram: DiagramData;
  /** Called after each finished change, not while something is dragged */
  onChange: (diagram: DiagramData) => void;
  className?: string;
};

function Editor({
  initialDiagram,
  onChange,
  className = "",
}: DiagramEditorProps) {
  const history = useHistory(initialDiagram, onChange);
  const { saved, diagram, commit, preview, undo, redo } = history;
  const [storedSelection, setSelection] = useState<Selection>(NOTHING);
  const [view, setView] = useState<View>("canvas");
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [mermaidCode, setMermaidCode] = useState<string | null>(null);
  const { screenToFlowPosition, flowToScreenPosition, fitView } =
    useReactFlow();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Undo, or a change to the JSON, can remove what was selected
  const items = getItems(diagram);
  const selection: Selection = {
    items: new Set(
      items
        .map(({ key }) => key)
        .filter((key) => storedSelection.items.has(key))
    ),
    edgeId:
      diagram.edges.find(({ id }) => id === storedSelection.edgeId)?.id ?? null,
  };

  const getCenter = () => {
    const box = canvasRef.current?.getBoundingClientRect();
    return box
      ? screenToFlowPosition({
          x: box.left + box.width / 2,
          y: box.top + box.height / 2,
        })
      : { x: 200, y: 200 };
  };

  /** Selects something new, and zooms out if it landed outside the view */
  const showAdded = (added: { diagram: DiagramData; key: string }) => {
    commit(added.diagram);
    setSelection(selectItems([added.key]));
    const box = canvasRef.current?.getBoundingClientRect();
    const rect = getItems(added.diagram).find(
      ({ key }) => key === added.key
    )?.rect;
    if (!(box && rect)) {
      return;
    }
    const start = flowToScreenPosition(rect);
    const end = flowToScreenPosition({
      x: rect.x + rect.width,
      y: rect.y + rect.height,
    });
    const isVisible =
      start.x >= box.left &&
      start.y >= box.top &&
      end.x <= box.right &&
      end.y <= box.bottom;
    if (!isVisible) {
      // After the canvas has it
      setTimeout(() => fitView({ padding: 0.06, duration: 200 }), 50);
    }
  };

  const handleAddNode = () => {
    showAdded(addNode(saved, getCenter()));
  };

  const handleAddGroup = () => {
    showAdded(
      addGroup(
        saved,
        getCenter(),
        items.filter(({ key }) => selection.items.has(key))
      )
    );
  };

  const handleDuplicate = () => {
    if (selection.items.size > 0) {
      const copy = duplicateItems(saved, selection.items);
      commit(copy.diagram);
      setSelection(selectItems(copy.keys));
    }
  };

  const handleDelete = () => {
    if (selection.edgeId) {
      commit(removeEdge(saved, selection.edgeId));
    } else if (selection.items.size > 0) {
      commit(removeItems(saved, selection.items));
    }
    setSelection(NOTHING);
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    const result = parseDiagramText(await file.text());
    if (result.ok) {
      setImportErrors([]);
      commit(result.diagram);
      setSelection(NOTHING);
    } else {
      setImportErrors(result.errors);
    }
  };

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one line for each shortcut
  const handleKey = (event: KeyboardEvent) => {
    const root = rootRef.current;
    if (!root || isForSomethingElse(event.target, root)) {
      return;
    }
    const key = event.key.toLowerCase();
    if (event.metaKey || event.ctrlKey) {
      const isRedo = key === "y" || (key === "z" && event.shiftKey);
      if (isRedo) {
        event.preventDefault();
        redo();
      } else if (key === "z") {
        event.preventDefault();
        undo();
      } else if (key === "d" && view === "canvas") {
        event.preventDefault();
        handleDuplicate();
      }
    } else if (view === "canvas" && (key === "delete" || key === "backspace")) {
      event.preventDefault();
      handleDelete();
    } else if (key === "escape") {
      setSelection(NOTHING);
    }
  };

  const handleKeyRef = useRef(handleKey);
  useEffect(() => {
    handleKeyRef.current = handleKey;
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => handleKeyRef.current(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  const handleCopyMermaid = () => {
    const code = jsonToMermaid(saved);
    setMermaidCode(code);
    navigator.clipboard.writeText(code);

    setTimeout(() => setMermaidCode(null), 3000);
  };

  return (
    <div className={`dgm dgm-editor ${className}`} ref={rootRef}>
      <div className="dgm-toolbar">
        <div className="dgm-row">
          <button
            className="dgm-button"
            disabled={view !== "canvas"}
            onClick={handleAddNode}
            type="button"
          >
            <SquarePlus />
            Box
          </button>
          <button
            className="dgm-button"
            disabled={view !== "canvas"}
            onClick={handleAddGroup}
            title="Around what is selected, or an empty one"
            type="button"
          >
            <Group />
            Group
          </button>
          <ToolButton isDisabled={!history.canUndo} label="Undo" onClick={undo}>
            <Undo2 />
          </ToolButton>
          <ToolButton isDisabled={!history.canRedo} label="Redo" onClick={redo}>
            <Redo2 />
          </ToolButton>
        </div>
        <div className="dgm-row">
          <ToolButton
            label="Replace with a JSON file"
            onClick={() => fileRef.current?.click()}
          >
            <Upload />
          </ToolButton>
          <ToolButton
            label="Download JSON"
            onClick={() => downloadDiagram(saved)}
          >
            <Download />
          </ToolButton>
          <input
            accept=".json,application/json"
            aria-label="JSON file"
            hidden
            onChange={(event) => {
              handleImport(event.target.files?.[0]);
              // The same file can be chosen again
              event.target.value = "";
            }}
            ref={fileRef}
            type="file"
          />
          <fieldset className="dgm-views">
            <legend className="dgm-hidden">View</legend>
            {VIEWS.map(({ value, label, icon: Icon }) => (
              <button
                aria-pressed={view === value}
                className="dgm-button"
                key={value}
                onClick={() => setView(value)}
                type="button"
              >
                <Icon />
                {label}
              </button>
            ))}
          </fieldset>
        </div>
      </div>

      {importErrors.length > 0 && (
        <div className="dgm-json-errors" role="alert">
          <p>The file wasn't loaded:</p>
          <ul>
            {importErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
          <button
            className="dgm-button"
            onClick={() => setImportErrors([])}
            type="button"
          >
            Close
          </button>
        </div>
      )}

      {view === "canvas" && (
        <div className="dgm-workspace">
          <div className="dgm-canvas" ref={canvasRef}>
            <Canvas
              commit={commit}
              diagram={diagram}
              onSelectionChange={setSelection}
              preview={preview}
              saved={saved}
              selection={selection}
            />
          </div>
          <aside aria-label="Properties" className="dgm-panel">
            <Properties
              commit={commit}
              diagram={diagram}
              onDelete={handleDelete}
              onDuplicate={handleDuplicate}
              onGroup={handleAddGroup}
              selection={selection}
            />
          </aside>
        </div>
      )}
      {view === "json" && <JsonView commit={commit} diagram={saved} />}
      {view === "preview" && (
        <div className="dgm-preview">
          <DiagramViewer diagram={saved} />
        </div>
      )}
      {view === "mermaid" && (
        <div className="dgm-mermaid space-y-2 gap-2 flex flex-col w-full relative h-full mb-10">
          <Button className="absolute right-4 top-4" size="icon" variant="default" onClick={handleCopyMermaid} >

            {mermaidCode === null ? <CopyCheck className="h-4 w-4" /> : <Check className="h-4 w-4 scale-[1.2] animate-in fade-in-0 duration-300" />}
          </Button>
          <pre className="bg-muted p-4 rounded-md font-mono text-sm overflow-auto max-h-[calc(100dvh-10rem)]">{jsonToMermaid(saved)}</pre>
        </div>
      )}
    </div>
  );
}

/** Edits a diagram on a canvas or as JSON. Saving is up to the app. */
export function DiagramEditor(props: DiagramEditorProps) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}
