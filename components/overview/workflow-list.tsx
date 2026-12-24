import { Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { OverviewWorkflow } from "@/lib/overview-shared";
import { getRelativeTime } from "@/lib/utils/time";
import { RunStatus } from "./run-status";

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
}: {
  workflow: OverviewWorkflow;
  showPrivate: boolean;
}) {
  return (
    <li className="relative grid gap-x-6 gap-y-2 px-4 py-3 transition-colors focus-within:bg-accent hover:bg-accent sm:grid-cols-[minmax(0,1fr)_11rem_7rem] sm:items-center">
      <div>
        <div className="flex items-center gap-2">
          <Link
            className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring"
            href={`/workflows/${workflow.id}`}
          >
            {workflow.name}
          </Link>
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
  if (workflows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed px-6 py-16 text-center">
        <p className="font-medium">No workflows yet</p>
        <p className="mt-1 mb-6 text-muted-foreground text-sm">
          Create the first one to see it and its runs here.
        </p>
        <NewWorkflowButton />
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div
        aria-hidden="true"
        className="hidden grid-cols-[minmax(0,1fr)_11rem_7rem] gap-x-6 border-b px-4 py-2 text-muted-foreground text-xs sm:grid"
      >
        <span>Name</span>
        <span>Last run</span>
        <span>Edited</span>
      </div>
      <ul className="divide-y">
        {workflows.map((workflow) => (
          <WorkflowRow
            key={workflow.id}
            showPrivate={showPrivate}
            workflow={workflow}
          />
        ))}
      </ul>
    </div>
  );
}
