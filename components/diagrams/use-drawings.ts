"use client";

import { useEffect, useRef } from "react";
import { useLoad } from "@/hooks/use-load";
import { isActiveRun, useReloadWhileActive } from "@/hooks/use-ticket-runs";
import { api, type SavedWorkflow } from "@/lib/api-client";
import type { TicketRun } from "@/lib/projects-shared";
import { drawsRepository } from "@/lib/ticket-launch";

const REPOSITORY_NAME = /([^/]+\/[^/]+?)(?:\.git)?\/?$/;

/** A run that draws a repository and hasn't added a diagram */
export type Drawing = {
  id: string;
  workflowId: string;
  repository: string;
  startedAt: string;
  /** Why it failed, or null while it is running */
  error: string | null;
};

type Execution = Awaited<ReturnType<typeof api.workflow.getExecutions>>[number];

const isActive = ({ status }: Execution) =>
  isActiveRun({ status: status as TicketRun["status"] });

function toDrawing(execution: Execution): Drawing {
  const { id, workflowId, input, startedAt, error } = execution;
  const url = (input as { repository_url?: unknown } | null)?.repository_url;
  return {
    id,
    workflowId,
    repository:
      (typeof url === "string" && url.trim().match(REPOSITORY_NAME)?.[1]) ||
      "a repository",
    startedAt: String(startedAt),
    error: isActive(execution) ? null : (error ?? "The run failed"),
  };
}

/** The oldest one, so a copy never takes its place */
async function findWorkflow(): Promise<SavedWorkflow | undefined> {
  const workflows = await api.workflow.getAll();
  return workflows
    .filter(({ nodes }) => drawsRepository(nodes))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(0);
}

/**
 * The workflow that draws repositories, with its runs that are still going and
 * the newest one if it failed. Calls onDrawn when one of them ends.
 */
export function useDrawings(groupId: string, onDrawn: () => Promise<void>) {
  const { data, isLoading, reload } = useLoad(groupId, async () => {
    const workflow = await findWorkflow();
    const executions = workflow
      ? await api.workflow.getExecutions(workflow.id)
      : [];
    return {
      workflow: workflow ?? null,
      drawings: executions
        .filter(
          (execution, index) =>
            isActive(execution) || (index === 0 && execution.status === "error")
        )
        .map(toDrawing),
    };
  });
  const activeCount =
    data?.drawings.filter(({ error }) => error === null).length ?? 0;
  useReloadWhileActive(activeCount > 0, isLoading, reload);

  const previousCount = useRef(0);
  useEffect(() => {
    if (activeCount < previousCount.current) {
      onDrawn();
    }
    previousCount.current = activeCount;
  }, [activeCount, onDrawn]);

  return {
    // null when there is none, undefined while that is not known
    workflow: data?.workflow,
    drawings: data?.drawings ?? [],
    reloadDrawings: reload,
  };
}
