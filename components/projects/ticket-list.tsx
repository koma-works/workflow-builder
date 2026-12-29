"use client";

import { Play } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useDebounceValue } from "usehooks-ts";
import { RunStatus } from "@/components/overview/run-status";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import { useLoad } from "@/hooks/use-load";
import { isActiveRun, useTicketRuns } from "@/hooks/use-ticket-runs";
import { api } from "@/lib/api-client";
import type {
  Project,
  ProjectRepositoryInfo,
  Ticket,
  TicketRun,
} from "@/lib/projects-shared";
import { EmptyState, LoadState } from "./load-state";
import { StartWorkflowDialog } from "./start-workflow-dialog";

function TicketRow({
  ticket,
  run,
  onStart,
}: {
  ticket: Ticket;
  run: TicketRun | undefined;
  onStart: () => void;
}) {
  const isReadOnlyMember = useIsReadOnlyMember();
  const details = [
    ticket.issueType,
    ticket.priority,
    ticket.assignee ?? "Unassigned",
  ].filter(Boolean);

  return (
    <li className="grid gap-x-6 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_7rem_9rem_5.5rem] sm:items-center">
      <div className="min-w-0">
        <a
          className="line-clamp-2 font-medium hover:underline"
          href={ticket.url}
          rel="noopener"
          target="_blank"
          title={ticket.summary}
        >
          <span className="mr-2 font-mono text-muted-foreground text-sm">
            {ticket.key}
          </span>
          {ticket.summary}
        </a>
        <p className="truncate text-muted-foreground text-sm">
          {details.join(", ")}
        </p>
      </div>
      <span className="w-fit max-w-full truncate rounded border px-1.5 text-sm">
        {ticket.status}
      </span>
      {run ? (
        <Link
          className="min-w-0 hover:underline"
          href={`/workflows/${run.workflowId}`}
          title={`Open ${run.workflowName}`}
        >
          <RunStatus
            activeRunCount={isActiveRun(run) ? 1 : 0}
            run={{ ...run, stepName: null }}
          />
        </Link>
      ) : (
        <span className="text-muted-foreground text-sm">Not started</span>
      )}
      {!isReadOnlyMember && (
        <Button
          aria-label={`Start a workflow for ${ticket.key}`}
          className="w-fit"
          onClick={onStart}
          size="sm"
          variant="outline"
        >
          <Play />
          Start
        </Button>
      )}
    </li>
  );
}

export function TicketList({
  project,
  repositories,
  statuses,
  assignee,
}: {
  project: Project;
  repositories: ProjectRepositoryInfo[];
  statuses: string[] | null;
  assignee: string | null;
}) {
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounceValue(search.trim(), 300);
  const [includeDone, setIncludeDone] = useState(false);
  const [selected, setSelected] = useState<Ticket | null>(null);
  const { data, error, isLoading, reload } = useLoad(
    `${includeDone}/${debouncedSearch}?statuses=${statuses?.join(",")}&assignee=${assignee}`,
    () =>
      api.project.getTickets(project.key, project.connectionId, {
        search: debouncedSearch,
        includeDone,
        statuses,
        assignee,
      })
  );
  const { runs, reload: reloadRuns } = useTicketRuns(project);

  const renderContent = () => {
    if (!data || error) {
      return <LoadState error={isLoading ? null : error} onRetry={reload} />;
    }
    if (data.tickets.length === 0) {
      return (
        <EmptyState
          title={
            debouncedSearch
              ? "No ticket matches your search"
              : "No open tickets"
          }
        />
      );
    }
    return (
      <>
        <ul
          aria-busy={isLoading}
          className="divide-y overflow-hidden rounded-lg border bg-card aria-busy:opacity-60"
        >
          {data.tickets.map((ticket) => (
            <TicketRow
              key={ticket.key}
              onStart={() => setSelected(ticket)}
              run={runs.get(ticket.key)}
              ticket={ticket}
            />
          ))}
        </ul>
        {data.hasMore && (
          <p className="mt-3 text-muted-foreground text-sm">
            Showing the {data.tickets.length} tickets updated last. Search to
            find older ones.
          </p>
        )}
      </>
    );
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Input
          aria-label="Search tickets"
          className="w-full sm:w-64"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search text or ticket number"
          type="search"
          value={search}
        />
        <div className="flex items-center gap-2">
          <Checkbox
            checked={includeDone}
            id="include-done"
            onCheckedChange={(checked) => setIncludeDone(checked === true)}
          />
          <Label htmlFor="include-done">Show done</Label>
        </div>
      </div>
      {renderContent()}
      {selected && (
        <StartWorkflowDialog
          activeRun={
            isActiveRun(runs.get(selected.key))
              ? runs.get(selected.key)
              : undefined
          }
          onClose={() => setSelected(null)}
          onStarted={reloadRuns}
          project={project}
          repositories={repositories}
          ticket={selected}
        />
      )}
    </>
  );
}
