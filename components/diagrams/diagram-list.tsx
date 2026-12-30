"use client";

import {
  createDiagram,
  parseDiagramText,
} from "@komaworks/diagram-editor/format";
import { Copy, FolderGit2, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { getDocsHref } from "@/components/docs/sections";
import { EmptyState, LoadState } from "@/components/projects/load-state";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/hooks/use-load";
import { api } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import type { DiagramSummary } from "@/lib/diagrams-shared";
import { getRelativeTime } from "@/lib/utils/time";
import { BUILT_IN_DIAGRAMS } from "./built-in-diagrams";
import { DrawDialog } from "./draw-dialog";
import { useCreateDiagram } from "./use-create-diagram";
import { type Drawing, useDrawings } from "./use-drawings";

const getBoxLabel = (count: number) =>
  count === 1 ? "1 box" : `${count} boxes`;

const ROW_CLASS =
  "relative flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 transition-colors focus-within:bg-accent hover:bg-accent";
const LINK_CLASS =
  "min-w-0 truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset";

function DiagramRow({ diagram }: { diagram: DiagramSummary }) {
  return (
    <li className={ROW_CLASS}>
      <Link className={LINK_CLASS} href={`/diagrams/${diagram.id}`}>
        {diagram.title}
      </Link>
      <span className="text-muted-foreground text-sm">
        {getBoxLabel(diagram.boxCount)}, changed{" "}
        {getRelativeTime(diagram.updatedAt)}
      </span>
    </li>
  );
}

/** Repositories that an agent is reading, and the last one if that failed */
function DrawingRows({ drawings }: { drawings: Drawing[] }) {
  if (drawings.length === 0) {
    return null;
  }
  return (
    <ul
      aria-label="Diagrams being drawn"
      className="mb-4 divide-y overflow-hidden rounded-lg border border-dashed"
    >
      {drawings.map(({ id, workflowId, repository, startedAt, error }) => (
        <li className={ROW_CLASS} key={id}>
          <Link className={LINK_CLASS} href={`/workflows/${workflowId}`}>
            {error === null
              ? `Drawing ${repository}`
              : `Couldn't draw ${repository}`}
          </Link>
          <span
            className="text-muted-foreground text-sm data-[failed=true]:text-destructive"
            data-failed={error !== null}
          >
            {error ?? `Reading the code, started ${getRelativeTime(startedAt)}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

function BuiltInDiagrams({ canCreate }: { canCreate: boolean }) {
  const { create, isCreating } = useCreateDiagram();
  return (
    <section aria-labelledby="built-in-heading" className="mt-10">
      <h2 className="font-semibold" id="built-in-heading">
        From the docs
      </h2>
      <p className="mt-1 mb-3 text-muted-foreground text-sm">
        The Docs pages show these to everyone. Editing makes a copy for your
        group, and the docs stay as they are.
      </p>
      <ul className="divide-y overflow-hidden rounded-lg border bg-card">
        {BUILT_IN_DIAGRAMS.map(({ diagram, docsPage }) => (
          <li className={ROW_CLASS} key={docsPage}>
            <Link className={LINK_CLASS} href={getDocsHref(docsPage)}>
              {diagram.title}
            </Link>
            {canCreate && (
              <Button
                aria-label={`Edit a copy of ${diagram.title}`}
                className="relative"
                disabled={isCreating}
                onClick={() => create(diagram)}
                size="sm"
                variant="outline"
              >
                <Copy />
                Edit a copy
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CreateButtons({ onDraw }: { onDraw: () => void }) {
  const { create, isCreating } = useCreateDiagram();
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    const result = parseDiagramText(await file.text());
    if (result.ok) {
      await create(result.diagram);
    } else {
      toast.error("This file is not a diagram", {
        description: result.errors.slice(0, 3).join(". "),
      });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        accept=".json,application/json"
        aria-label="Diagram JSON file"
        hidden
        onChange={(event) => {
          handleFile(event.target.files?.[0]);
          // The same file can be chosen again
          event.target.value = "";
        }}
        ref={fileRef}
        type="file"
      />
      <Button
        disabled={isCreating}
        onClick={() => fileRef.current?.click()}
        variant="outline"
      >
        <Upload />
        Import JSON
      </Button>
      <Button onClick={onDraw} variant="outline">
        <FolderGit2 />
        From a repository
      </Button>
      <Button
        disabled={isCreating}
        onClick={() => create(createDiagram("New diagram"))}
      >
        <Plus />
        New diagram
      </Button>
    </div>
  );
}

export function DiagramList() {
  const { data: session } = useSession();
  // Load again when the user switches group
  const { data, error, isLoading, reload } = useLoad(
    session?.activeGroupId ?? "",
    api.diagram.getAll
  );
  const { workflow, drawings, reloadDrawings } = useDrawings(
    session?.activeGroupId ?? "",
    reload
  );
  const [isDrawing, setIsDrawing] = useState(false);

  const renderContent = () => {
    if (!data || error) {
      return <LoadState error={isLoading ? null : error} onRetry={reload} />;
    }
    if (data.diagrams.length === 0) {
      return (
        <EmptyState title="No diagrams yet">
          {data.canCreate
            ? "Have one drawn from a repository, start with an empty one, or edit a copy of one from the docs."
            : "An owner or admin of your group can add them."}
        </EmptyState>
      );
    }
    return (
      <ul className="divide-y overflow-hidden rounded-lg border bg-card">
        {data.diagrams.map((diagram) => (
          <DiagramRow diagram={diagram} key={diagram.id} />
        ))}
      </ul>
    );
  };

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-4xl">Diagrams</h1>
          <p className="mt-2 text-muted-foreground">
            Draw how things fit together, on a canvas or as JSON
          </p>
        </div>
        {data?.canCreate && <CreateButtons onDraw={() => setIsDrawing(true)} />}
      </div>
      <DrawingRows drawings={drawings} />
      {renderContent()}
      <BuiltInDiagrams canCreate={data?.canCreate ?? false} />
      {isDrawing && (
        <DrawDialog
          onClose={() => setIsDrawing(false)}
          onStarted={reloadDrawings}
          workflow={workflow}
        />
      )}
    </div>
  );
}
