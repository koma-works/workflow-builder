"use client";

import {
  type DiagramData,
  DiagramEditor,
  DiagramViewer,
} from "@komaworks/diagram-editor";
import { formatDiagram } from "@komaworks/diagram-editor/format";
import { useSetAtom } from "jotai";
import { ArrowLeft, Copy, CopyCheck, FileDownIcon, MoreHorizontal, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppHeader } from "@/components/app-header";
import { AuthDialog } from "@/components/auth/dialog";
import { ConfirmOverlay } from "@/components/overlays/confirm-overlay";
import { useOverlay } from "@/components/overlays/overlay-provider";
import { LoadState } from "@/components/projects/load-state";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLoad } from "@/hooks/use-load";
import { api } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import type { SavedDiagram } from "@/lib/diagrams-shared";
import { getErrorMessage } from "@/lib/utils";
import { resetEditorAtom } from "@/lib/workflow-store";
import { type SaveState, useAutosave } from "./use-autosave";
import { useCreateDiagram } from "./use-create-diagram";

import { jsonToMermaid } from "@komaworks/diagram-editor";

function BackLink() {
  return (
    <Button asChild size="icon" title="All diagrams" variant="ghost">
      <Link aria-label="All diagrams" href="/diagrams">
        <ArrowLeft />
      </Link>
    </Button>
  );
}

function SaveStatus({
  state,
  onRetry,
  onReload,
}: {
  state: SaveState;
  onRetry: () => void;
  onReload: () => void;
}) {
  if (state.status === "conflict") {
    return (
      <div className="flex flex-wrap items-center gap-2" role="alert">
        <span className="text-destructive text-sm">
          Someone else changed this diagram. Your last changes aren't saved.
        </span>
        <Button onClick={onReload} size="sm" variant="outline">
          Load theirs
        </Button>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="flex flex-wrap items-center gap-2" role="alert">
        <span className="text-destructive text-sm">
          Not saved: {state.message}
        </span>
        <Button onClick={onRetry} size="sm" variant="outline">
          Try again
        </Button>
      </div>
    );
  }
  return (
    <span aria-live="polite" className="text-muted-foreground text-sm">
      {state.status === "saved" ? "Saved" : "Saving"}
    </span>
  );
}

function EditableDiagram({
  saved,
  onReload,
}: {
  saved: SavedDiagram;
  onReload: () => void;
}) {
  const router = useRouter();
  const { open: openOverlay } = useOverlay();
  const { create, isCreating } = useCreateDiagram();
  const { state, save, retry, cancel } = useAutosave(saved);
  const [current, setCurrent] = useState(saved.diagram);

  const handleChange = (diagram: DiagramData) => {
    setCurrent(diagram);
    save(diagram);
  };

  const handleDelete = () =>
    openOverlay(ConfirmOverlay, {
      title: "Delete diagram",
      message: `Delete "${current.title}" for everyone in the group? This can't be undone.`,
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: async () => {
        try {
          cancel();
          await api.diagram.delete(saved.id);
          router.push("/diagrams");
        } catch (error) {
          toast.error(getErrorMessage(error));
        }
      },
    });

  const handleExport = () => {
    const mermaid = jsonToMermaid(current);
    navigator.clipboard.writeText(mermaid);
    toast.success("Mermaid code created", {
      duration: Infinity,
      position: "top-right",
      className: "bg-green-500 text-white",
      icon: <CopyCheck className="h-4 w-4" />,
      description: "The Mermaid code has been created",
      action: {
        label: "Copy",
        onClick: () => navigator.clipboard.writeText(mermaid),
      },
    });
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1.5">
        <BackLink />
        <h1 className="min-w-0 truncate font-semibold">
          {current.title || "Untitled"}
        </h1>
        <SaveStatus onReload={onReload} onRetry={retry} state={state} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              aria-label="More actions"
              className="ml-auto"
              size="icon"
              variant="ghost"
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              disabled={isCreating}
              onClick={() =>
                create({ ...current, title: `${current.title} (copy)` })
              }
            >
              <Copy />
              Make a copy
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleDelete} variant="destructive">
              <Trash2 />
              Delete
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleExport} variant="default">
              <FileDownIcon />
              Export
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <DiagramEditor
        className="flex-1"
        initialDiagram={saved.diagram}
        onChange={handleChange}
      />
    </>
  );
}

function ReadOnlyDiagram({ diagram }: { diagram: DiagramData }) {
  const href = `data:application/json;charset=utf-8,${encodeURIComponent(formatDiagram(diagram))}`;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b px-3 py-1.5">
        <BackLink />
        <h1 className="min-w-0 truncate font-semibold">{diagram.title}</h1>
        <span className="text-muted-foreground text-sm">Read only</span>
        <Button asChild className="ml-auto" size="sm" variant="outline">
          <a download={`${diagram.title}.json`} href={href}>
            Download JSON
          </a>
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <DiagramViewer diagram={diagram} />
      </div>
    </>
  );
}

function LoadedDiagram({ diagramId }: { diagramId: string }) {
  const { data, error, isLoading, reload } = useLoad(diagramId, () =>
    api.diagram.get(diagramId)
  );

  if (!data || error) {
    return <LoadState error={isLoading ? null : error} onRetry={reload} />;
  }
  return data.canEdit ? (
    // A newer version starts a new editor
    <EditableDiagram key={data.updatedAt} onReload={reload} saved={data} />
  ) : (
    <ReadOnlyDiagram diagram={data.diagram} />
  );
}

/** One diagram: the editor, or only the drawing for group members */
export function DiagramPage({ diagramId }: { diagramId: string }) {
  const { data: session, isPending } = useSession();
  const resetEditor = useSetAtom(resetEditorAtom);

  // Opening a workflow from here loads its saved state, not what was left in
  // the editor
  useEffect(() => {
    resetEditor();
  }, [resetEditor]);

  return (
    <div className="pointer-events-auto flex h-dvh flex-col bg-background">
      <AppHeader section="diagrams" />
      {session && <LoadedDiagram diagramId={diagramId} />}
      {!(session || isPending) && (
        <div className="mx-auto max-w-md py-24">
          <h1 className="display mb-8 text-4xl">Sign in to see this diagram</h1>
          <AuthDialog>
            <Button>Sign in</Button>
          </AuthDialog>
        </div>
      )}
    </div>
  );
}
