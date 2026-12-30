"use client";

import { BookOpen, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { IntegrationIcon } from "@/components/ui/integration-icon";
import { useCanAddWorkflows } from "@/hooks/use-can-add-workflows";
import { useInitialization } from "@/hooks/use-initialization";
import { isActiveRun } from "@/hooks/use-ticket-runs";
import { api } from "@/lib/api-client";
import type {
  Project,
  ProjectRepositoryInfo,
  RepositoryConnection,
  RepositoryRun,
} from "@/lib/projects-shared";
import { getErrorMessage } from "@/lib/utils";
import { getRelativeTime } from "@/lib/utils/time";
import { getInitializationExample } from "@/lib/workflow-examples";
import { KnowledgeSheet } from "./knowledge-sheet";
import { LinkRepositoryDialog } from "./link-repository-dialog";

function getRunLabel(run: RepositoryRun): string {
  if (run.status === "waiting") {
    return "Waiting for you";
  }
  if (isActiveRun(run)) {
    return `Reading the code, started ${getRelativeTime(run.startedAt)}`;
  }
  const time = getRelativeTime(run.completedAt ?? run.startedAt);
  return run.status === "success"
    ? `Knowledge saved ${time}`
    : `Reading the code failed ${time}`;
}

function RepositoryItem({
  project,
  repository,
  run,
  canInitialize,
  onInitialize,
  onUnlink,
}: {
  project: Project;
  repository: ProjectRepositoryInfo;
  run: RepositoryRun | undefined;
  canInitialize: boolean;
  onInitialize: () => Promise<void>;
  onUnlink: () => Promise<void>;
}) {
  const [isStarting, setIsStarting] = useState(false);
  const [isKnowledgeOpen, setIsKnowledgeOpen] = useState(false);

  const initialize = async () => {
    setIsStarting(true);
    await onInitialize();
    setIsStarting(false);
  };

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <IntegrationIcon
        className="size-4 shrink-0"
        integration={repository.provider}
      />
      <div className="min-w-0 flex-1">
        <a
          className="block truncate font-medium text-sm hover:underline"
          href={repository.url}
          rel="noopener"
          target="_blank"
          title={repository.fullName}
        >
          {repository.fullName}
        </a>
        <p className="text-muted-foreground text-xs">
          {repository.isReadable
            ? repository.defaultBranch
            : "Linked with a connection you can't use"}
        </p>
        {run && (
          <Link
            className="block text-muted-foreground text-xs hover:underline data-[status=error]:text-destructive"
            data-status={run.status}
            href={`/workflows/${run.workflowId}`}
            title={`Open ${run.workflowName}`}
          >
            {getRunLabel(run)}
          </Link>
        )}
      </div>
      <div className="-mr-2 flex shrink-0">
        <Button
          aria-label={`View knowledge about ${repository.fullName}`}
          onClick={() => setIsKnowledgeOpen(true)}
          size="icon"
          title="View knowledge"
          variant="ghost"
        >
          <BookOpen className="size-4" />
        </Button>
        <Button
          aria-label={`Unlink ${repository.fullName}`}
          onClick={onUnlink}
          size="icon"
          title="Unlink"
          variant="ghost"
        >
          <X className="size-4" />
        </Button>
      </div>
      {isKnowledgeOpen && (
        <KnowledgeSheet
          isStarting={isStarting}
          onClose={() => setIsKnowledgeOpen(false)}
          onInitialize={canInitialize ? initialize : undefined}
          project={project}
          repository={repository}
          run={run}
        />
      )}
    </li>
  );
}

/** Shown while no workflow starts when a repository is linked */
function AddInitialization({ onAdded }: { onAdded: () => Promise<void> }) {
  const router = useRouter();
  const [isAdding, setIsAdding] = useState(false);

  const add = async () => {
    setIsAdding(true);
    try {
      const example = getInitializationExample(await api.integration.getAll());
      const { id, name } = await api.workflow.create(example);
      const isReady = example.nodes.every(
        ({ data }) => data.type === "trigger" || data.config?.integrationId
      );
      if (isReady) {
        toast.success(`Added ${name}. It starts when you link a repository.`);
        await onAdded();
      } else {
        toast.success(`Added ${name}. Choose the connection of its steps.`);
        router.push(`/workflows/${id}`);
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
      setIsAdding(false);
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-dashed p-4 text-sm">
      <p className="mb-3 text-muted-foreground">
        A workflow can read each repository when you link it, and save what it
        learns for ticket reviews and coding agents.
      </p>
      <Button disabled={isAdding} onClick={add} size="sm" variant="outline">
        <Plus />
        {isAdding ? "Adding" : "Add workflow"}
      </Button>
    </div>
  );
}

export function RepositoryList({
  project,
  connections,
  repositories,
  onChange,
}: {
  project: Project;
  connections: RepositoryConnection[];
  repositories: ProjectRepositoryInfo[];
  onChange: () => Promise<void>;
}) {
  const [isLinking, setIsLinking] = useState(false);
  const canAddWorkflows = useCanAddWorkflows();
  const { workflow, reloadWorkflow, runs, initialize } = useInitialization(
    project,
    repositories
  );

  const start = async (repository: ProjectRepositoryInfo) => {
    try {
      const started = await initialize(repository);
      if (started) {
        toast.success(`Started ${started.name} for ${repository.fullName}`);
      }
    } catch (error) {
      toast.error(
        `Could not read the code of ${repository.fullName}: ${getErrorMessage(error)}`
      );
    }
  };

  const unlink = async (repository: ProjectRepositoryInfo) => {
    try {
      await api.project.unlinkRepository(
        project.key,
        project.connectionId,
        repository.id
      );
      toast.success(`Unlinked ${repository.fullName}`);
      await onChange();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  return (
    <section aria-labelledby="repositories-heading">
      <div className="mb-3 flex h-10 items-center justify-between">
        <h2 className="font-semibold" id="repositories-heading">
          Repositories
        </h2>
        <Button onClick={() => setIsLinking(true)} size="sm" variant="ghost">
          <Plus />
          Link
        </Button>
      </div>
      {repositories.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-muted-foreground text-sm">
          Link the Bitbucket or GitHub repositories of this project to see their
          pull requests and to start work on them.
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {repositories.map((repository) => (
            <RepositoryItem
              canInitialize={Boolean(workflow)}
              key={repository.id}
              onInitialize={() => start(repository)}
              onUnlink={() => unlink(repository)}
              project={project}
              repository={repository}
              run={runs.get(repository.url)}
            />
          ))}
        </ul>
      )}
      {workflow === null && canAddWorkflows && (
        <AddInitialization onAdded={reloadWorkflow} />
      )}
      {isLinking && (
        <LinkRepositoryDialog
          connections={connections}
          linked={repositories}
          onClose={() => setIsLinking(false)}
          onLinked={async (repository) => {
            toast.success(`Linked ${repository.fullName}`);
            await onChange();
            await start(repository);
          }}
          project={project}
        />
      )}
    </section>
  );
}
