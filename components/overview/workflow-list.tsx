import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import type { OverviewWorkflow } from "@/lib/overview-shared";
import { getRelativeTime } from "@/lib/utils/time";
import { RunStatus } from "./run-status";
import { useRouter } from "next/navigation";
import { isWorkflowOwnerAtom } from "@/lib/workflow-store";
import { useAtomValue } from "jotai/react";
import { useSession } from "@/lib/auth-client";

export function NewWorkflowButton() {
  return (
    <Button asChild>
      <Link href="/workflows/new">
        <Plus />
        New workflow
      </Link>
    </Button>
  );
}

function WorkflowRow({
  workflow,
  showPrivate,
  onDelete,
}: {
  workflow: OverviewWorkflow;
  showPrivate: boolean;
  onDelete: (id: string) => Promise<void>;
}) {

  const router = useRouter();
  const canDelete = workflow.isOwner && workflow.canEdit;

  const handleDelete = async (e: React.MouseEvent<HTMLButtonElement>): Promise<void> => {
    e.preventDefault();
    e.stopPropagation();

    await onDelete(workflow.id);
  };

  return (
    <li className="relative grid gap-x-6 gap-y-2 px-4 py-3 transition-colors focus-within:bg-accent hover:bg-accent sm:grid-cols-[minmax(0,1fr)_11rem_7rem_40px] sm:items-center">
      <div>
        <div  className="flex items-center gap-2">
          <Button
          variant={"link"}
            className="truncate font-medium outline-none  after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring pointer-events-auto"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              router.push(`/workflows/${workflow.id}`);
            }}
          >
            {workflow.name}
          </Button>
          {showPrivate && !workflow.isShared && (
            <span className="shrink-0 rounded border px-1.5 text-muted-foreground text-xs">
              Only you
            </span>
          )}
        </div>
        {workflow.description && (
          <p className="truncate text-muted-foreground text-sm">
            {workflow.description}
          </p>
        )}
      </div>
      <RunStatus activeRunCount={workflow.activeRunCount} run={workflow.run} />
      <p
        className="hidden text-muted-foreground text-sm sm:block"
        title={new Date(workflow.updatedAt).toLocaleString()}
      >
        {getRelativeTime(workflow.updatedAt)}
      </p>
      {canDelete && (
        <Button size="icon" variant="ghost" onClick={handleDelete}>
          <Trash2 className="size-4 " />
        </Button>
      )}
    </li>
    
  );
}

export function WorkflowList({
  workflows,
  showPrivate,
}: {
  workflows: OverviewWorkflow[];
  /** Mark the workflows that are not shared with any group */
  showPrivate: boolean;
}) {
  const isReadOnlyMember = useIsReadOnlyMember();

  if (workflows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed px-6 py-16 text-center">
        <p className="font-medium">No workflows yet</p>
        <p className="mt-1 mb-6 text-muted-foreground text-sm">
          {isReadOnlyMember
            ? "Workflows that a group owner or admin adds show up here."
            : "Create the first one to see it and its runs here."}
        </p>
        {!isReadOnlyMember && <NewWorkflowButton />}
      </div>
    );
  }

  const deleteWorkflow = async (id: string): Promise<void> => {
    console.log("Deleting workflow:", id);
    const response = await fetch(`/api/workflows/${id}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!response.ok) {
      throw new Error("Failed to delete workflow");
    }


  }

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div
        aria-hidden="true"
        className="hidden grid-cols-[minmax(0,1fr)_11rem_7rem_40px] gap-x-6 border-b px-4 py-2 text-muted-foreground text-xs sm:grid"
      >
        <span>Name</span>
        <span>Last run</span>
        <span>Edited</span>
        <span></span>
      </div>
      <ul className="divide-y">
        {workflows.map((workflow) => (
          <WorkflowRow
            onDelete={() => deleteWorkflow(workflow.id)}
            key={workflow.id}
            showPrivate={showPrivate}
            workflow={workflow}
          />
        ))}
      </ul>
    </div>
  );
}
