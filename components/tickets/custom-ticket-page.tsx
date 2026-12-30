"use client";

import { ArrowLeft, Pencil, Play, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmOverlay } from "@/components/overlays/confirm-overlay";
import { useOverlay } from "@/components/overlays/overlay-provider";
import { RunStatus } from "@/components/overview/run-status";
import { LoadState } from "@/components/projects/load-state";
import { StartWorkflowDialog } from "@/components/projects/start-workflow-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import { useLoad } from "@/hooks/use-load";
import { isActiveRun, useReloadWhileActive } from "@/hooks/use-ticket-runs";
import { api } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import type {
  CustomTicketDetails,
  ProjectDetails,
} from "@/lib/projects-shared";
import { getErrorMessage } from "@/lib/utils";
import { getRelativeTime } from "@/lib/utils/time";
import { CustomTicketDialog } from "./custom-ticket-dialog";
import { JiraStatusBadge } from "./jira-status-badge";

function Comments({ comments }: Pick<CustomTicketDetails, "comments">) {
  return (
    <section aria-labelledby="comments-heading">
      <h2 className="mb-3 font-semibold" id="comments-heading">
        Comments from workflows
      </h2>
      {comments.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          None yet. A workflow can add one with the Update Ticket step.
        </p>
      ) : (
        <ul className="space-y-4">
          {comments.map(({ id, body, workflowName, createdAt }) => (
            <li className="rounded-lg border bg-card px-4 py-3" key={id}>
              <p className="mb-2 text-muted-foreground text-sm">
                {workflowName ?? "Deleted workflow"},{" "}
                {getRelativeTime(createdAt)}
              </p>
              <p className="whitespace-pre-wrap break-words text-sm">{body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A ticket that only exists in this app. Jira tickets open in Jira. */
export function CustomTicketPage({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const { data: session } = useSession();
  const { open: openOverlay } = useOverlay();
  const isReadOnlyMember = useIsReadOnlyMember();
  const [isEditing, setIsEditing] = useState(false);
  const [startDetails, setStartDetails] = useState<ProjectDetails | null>(null);
  const { data, error, isLoading, reload } = useLoad(
    `${session?.activeGroupId ?? ""}/${ticketId}`,
    () => api.ticket.get(ticketId)
  );
  const run = data?.run ?? undefined;
  useReloadWhileActive(isActiveRun(run), isLoading, reload);

  if (!data) {
    return <LoadState error={isLoading ? null : error} onRetry={reload} />;
  }
  const { ticket, project, comments } = data;

  // The dialog needs the repositories linked to the project
  const openStart = async () => {
    try {
      setStartDetails(await api.project.get(project.key, project.connectionId));
    } catch (openError) {
      toast.error(getErrorMessage(openError));
    }
  };

  const confirmDelete = () =>
    openOverlay(ConfirmOverlay, {
      title: `Delete ${ticket.key}`,
      message: "This deletes the ticket and its comments for the whole group.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: async () => {
        try {
          await api.ticket.delete(ticketId);
          toast.success(`Deleted ${ticket.key}`);
          router.push(project.url);
        } catch (deleteError) {
          toast.error(getErrorMessage(deleteError));
        }
      },
    });

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        className="mb-4 inline-flex items-center gap-2 text-muted-foreground text-sm hover:text-foreground"
        href={project.url}
      >
        <ArrowLeft className="size-4" />
        {project.name}
      </Link>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-1 flex items-center gap-2">
            <span className="font-mono text-muted-foreground text-sm">
              {ticket.key}
            </span>
            <Badge variant="outline">Custom</Badge>
          </p>
          <h1 className="break-words font-semibold text-2xl">
            {ticket.summary}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground text-sm">
            <JiraStatusBadge
              status={ticket.status}
              statusCategory={ticket.statusCategory}
            />
            {ticket.updated && (
              <span>Changed {getRelativeTime(ticket.updated)}</span>
            )}
            {run && (
              <Link
                className="hover:underline"
                href={`/workflows/${run.workflowId}`}
                title={`Open ${run.workflowName}`}
              >
                <RunStatus
                  activeRunCount={isActiveRun(run) ? 1 : 0}
                  run={{ ...run, stepName: null }}
                />
              </Link>
            )}
          </div>
        </div>
        {!isReadOnlyMember && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={confirmDelete} variant="ghost">
              <Trash2 />
              Delete
            </Button>
            <Button onClick={() => setIsEditing(true)} variant="outline">
              <Pencil />
              Edit
            </Button>
            <Button onClick={openStart}>
              <Play />
              Start workflow
            </Button>
          </div>
        )}
      </div>

      <section aria-labelledby="description-heading" className="mb-10">
        <h2 className="mb-3 font-semibold" id="description-heading">
          Description
        </h2>
        <p className="whitespace-pre-wrap break-words">
          {ticket.description || (
            <span className="text-muted-foreground">No description</span>
          )}
        </p>
      </section>
      <Comments comments={comments} />

      {isEditing && (
        <CustomTicketDialog
          existing={{ id: ticketId, ticket }}
          onClose={() => setIsEditing(false)}
          onSaved={() => {
            setIsEditing(false);
            reload();
          }}
          project={project}
        />
      )}
      {startDetails && (
        <StartWorkflowDialog
          activeRun={isActiveRun(run) ? run : undefined}
          onClose={() => setStartDetails(null)}
          onStarted={reload}
          project={project}
          repositories={startDetails.repositories}
          ticket={ticket}
        />
      )}
    </div>
  );
}
