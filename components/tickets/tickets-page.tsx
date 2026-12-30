"use client";

import { ClipboardCheck, Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { RunStatus } from "@/components/overview/run-status";
import {
  EmptyState,
  LoadState,
  PartialFailure,
} from "@/components/projects/load-state";
import { StartWorkflowDialog } from "@/components/projects/start-workflow-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCanAddWorkflows } from "@/hooks/use-can-add-workflows";
import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import { useLoad } from "@/hooks/use-load";
import { isActiveRun, useReloadWhileActive } from "@/hooks/use-ticket-runs";
import { api } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import {
  isCustomProject,
  type ProjectDetails,
  type SavedTicket,
  type SavedTickets,
} from "@/lib/projects-shared";
import { cn, getErrorMessage } from "@/lib/utils";
import { getRelativeTime } from "@/lib/utils/time";
import { EXAMPLE_LABEL, getTicketExamples } from "@/lib/workflow-examples";
import { JiraSetupDialog } from "./jira-setup-dialog";
import { JiraStatusBadge } from "./jira-status-badge";
import { TicketLink } from "./ticket-link";

function matches(ticket: SavedTicket, search: string): boolean {
  const { key, summary, project, labels, status } = ticket;
  return [key, summary, project.name, status, ...labels]
    .join(" ")
    .toLowerCase()
    .includes(search.trim().toLowerCase());
}

/** Keeps the order: the project with the last changed ticket comes first */
function groupByProject(tickets: SavedTicket[]): SavedTicket[][] {
  const groups = new Map<string, SavedTicket[]>();
  for (const ticket of tickets) {
    const id = `${ticket.project.site}/${ticket.project.key}`;
    groups.set(id, [...(groups.get(id) ?? []), ticket]);
  }
  return [...groups.values()];
}

function TicketRow({
  ticket,
  isOpening,
  onValidate,
  onSynced,
}: {
  ticket: SavedTicket;
  isOpening: boolean;
  onValidate: () => void;
  onSynced: () => Promise<void>;
}) {
  const { run } = ticket;
  const isCustom = isCustomProject(ticket.project);
  const [isSyncing, setIsSyncing] = useState(false);
  const isReadOnlyMember = useIsReadOnlyMember();
  const details = [
    ticket.issueType,
    !isCustom && (ticket.assignee ?? "Unassigned"),
    ticket.updated && `changed ${getRelativeTime(ticket.updated)}`,
  ].filter(Boolean);

  const sync = async () => {
    setIsSyncing(true);
    try {
      const { isRemoved } = await api.ticket.sync(ticket.id);
      if (isRemoved) {
        toast.warning(
          `${ticket.key} was removed, because your Jira connection can't open it anymore`
        );
      } else {
        toast.success(`${ticket.key} is up to date with Jira`);
      }
      await onSynced();
    } catch (error) {
      toast.error(`Couldn't sync ${ticket.key}: ${getErrorMessage(error)}`);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <li className="grid gap-x-6 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_7rem_9rem_12rem] sm:items-center">
      <div className="min-w-0">
        <TicketLink project={ticket.project} ticket={ticket} />
        <p className="truncate text-muted-foreground text-sm first-letter:uppercase">
          {details.join(", ")}
        </p>
        {isCustom && (
          <Badge className="mt-1" variant="outline">
            Custom
          </Badge>
        )}
        <ul aria-label="Labels" className="mt-1 flex flex-wrap gap-1">
          {ticket.labels.map((label) => (
            <li
              className="rounded bg-muted px-1.5 text-muted-foreground text-xs"
              key={label}
            >
              {label}
            </li>
          ))}
        </ul>
      </div>

      <JiraStatusBadge
        status={ticket.status}
        statusCategory={ticket.statusCategory}
      />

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
      <div className="flex gap-2 sm:justify-end">
        {!isCustom && (
          <Button
            aria-label={`Sync ${ticket.key} from Jira`}
            disabled={isSyncing}
            onClick={sync}
            size="sm"
            title="Get the newest version from Jira"
            variant="ghost"
          >
            <RefreshCw className={cn(isSyncing && "animate-spin")} />
            Sync
          </Button>
        )}
        {!isReadOnlyMember && (
          <Button
            aria-label={`Validate ${ticket.key}`}
            disabled={isOpening}
            onClick={onValidate}
            size="sm"
            variant="outline"
          >
            <ClipboardCheck />
            Validate
          </Button>
        )}
      </div>
    </li>
  );
}

function ProjectTickets({
  tickets,
  openingId,
  onValidate,
  onSynced,
}: {
  tickets: SavedTicket[];
  openingId: string | null;
  onValidate: (ticket: SavedTicket) => void;
  onSynced: () => Promise<void>;
}) {
  const { project } = tickets[0];
  const headingId = `project-${project.site}-${project.key}`;
  return (
    <section aria-labelledby={headingId}>
      <h2
        className="mb-3 flex items-baseline gap-2 font-semibold"
        id={headingId}
      >
        <Link
          className="hover:underline"
          href={`/projects/${project.key}?connection=${project.connectionId}`}
        >
          {project.name}
        </Link>
        <span className="font-mono font-normal text-muted-foreground text-sm">
          {project.key}
        </span>
        <span className="ml-auto font-normal text-muted-foreground text-sm">
          {tickets.length === 1 ? "1 ticket" : `${tickets.length} tickets`}
        </span>
      </h2>
      <ul className="divide-y overflow-hidden rounded-lg border bg-card">
        {tickets.map((ticket) => (
          <TicketRow
            isOpening={openingId === ticket.id}
            key={ticket.id}
            onSynced={onSynced}
            onValidate={() => onValidate(ticket)}
            ticket={ticket}
          />
        ))}
      </ul>
    </section>
  );
}

function NoTickets({ workflows }: Pick<SavedTickets, "workflows">) {
  const router = useRouter();
  const [isAdding, setIsAdding] = useState(false);
  const { data: session } = useSession();
  const canAdd = useCanAddWorkflows();

  const addExamples = async () => {
    setIsAdding(true);
    try {
      const examples = getTicketExamples(
        await api.integration.getAll(),
        session?.activeGroupId
      );
      await api.workflow.create(examples.validate);
      const { id } = await api.workflow.create(examples.track);
      toast.success("Added Track Jira tickets and Validate Jira ticket", {
        description: "Set up the call from Jira on the Tickets page.",
      });
      router.push(`/workflows/${id}`);
    } catch (error) {
      toast.error(getErrorMessage(error));
      setIsAdding(false);
    }
  };

  if (workflows.length > 0) {
    return (
      <EmptyState title="No tickets saved yet">
        <p className="mb-6">
          A ticket shows up here after Jira calls the webhook and the ticket
          passes the workflow's filter.
        </p>
        <div className="flex justify-center gap-2">
          <JiraSetupDialog />
          <Button asChild variant="outline">
            <Link href={`/workflows/${workflows[0].id}`}>
              Open {workflows[0].name}
            </Link>
          </Button>
        </div>
      </EmptyState>
    );
  }
  return (
    <EmptyState title="No workflow saves tickets yet">
      <p className="mx-auto mb-6 max-w-prose">
        The example has two workflows. One saves each changed Jira ticket that
        has the label {EXAMPLE_LABEL}, which you can change. The other validates
        a ticket when you ask for it.
      </p>
      {canAdd && (
        <Button disabled={isAdding} onClick={addExamples}>
          <Plus />
          {isAdding ? "Adding" : "Add example workflows"}
        </Button>
      )}
    </EmptyState>
  );
}

export function TicketsPage() {
  const { data: session } = useSession();
  const [search, setSearch] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [selected, setSelected] = useState<{
    ticket: SavedTicket;
    details: ProjectDetails;
  } | null>(null);
  // Load again when the user switches group
  const { data, error, isLoading, reload } = useLoad(
    session?.activeGroupId ?? "",
    api.ticket.getAll
  );
  useReloadWhileActive(
    data?.tickets.some(({ run }) => run !== null && isActiveRun(run)) ?? false,
    isLoading,
    reload
  );

  // The dialog needs the repositories linked to the project
  const openValidation = async (ticket: SavedTicket) => {
    setOpeningId(ticket.id);
    try {
      const { key, connectionId } = ticket.project;
      const details = await api.project.get(key, connectionId);
      setSelected({ ticket, details });
    } catch (openError) {
      toast.error(getErrorMessage(openError));
    } finally {
      setOpeningId(null);
    }
  };

  const renderContent = () => {
    if (!data) {
      return <LoadState error={isLoading ? null : error} onRetry={reload} />;
    }
    if (data.tickets.length === 0) {
      return <NoTickets workflows={data.workflows} />;
    }
    const tickets = data.tickets.filter((ticket) => matches(ticket, search));
    if (tickets.length === 0) {
      return <EmptyState title="No ticket matches your search" />;
    }
    return (
      <div className="space-y-8">
        {groupByProject(tickets).map((group) => (
          <ProjectTickets
            key={`${group[0].project.site}/${group[0].project.key}`}
            onSynced={reload}
            onValidate={openValidation}
            openingId={openingId}
            tickets={group}
          />
        ))}
        {data.hasMore && (
          <p className="text-muted-foreground text-sm">
            Showing the {data.tickets.length} tickets changed last.
          </p>
        )}
      </div>
    );
  };

  const activeRun = selected?.ticket.run ?? undefined;

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-4xl">Tickets</h1>
          <p className="mt-2 text-muted-foreground">
            Jira tickets saved by your workflows, and custom tickets, by project
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {data && data.tickets.length > 0 && <JiraSetupDialog />}
          <Input
            aria-label="Search tickets"
            className="w-full sm:w-64"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search tickets, projects or labels"
            type="search"
            value={search}
          />
        </div>
      </div>
      {data && error && (
        <PartialFailure>
          Couldn't refresh, so this list may be out of date: {error}
        </PartialFailure>
      )}
      {renderContent()}
      {selected && (
        <StartWorkflowDialog
          activeRun={isActiveRun(activeRun) ? activeRun : undefined}
          isValidation
          onClose={() => setSelected(null)}
          onStarted={reload}
          project={selected.details.project}
          repositories={selected.details.repositories}
          ticket={selected.ticket}
        />
      )}
    </>
  );
}
