"use client";

import { useLoad } from "@/hooks/use-load";
import { isActiveRun, useReloadWhileActive } from "@/hooks/use-ticket-runs";
import { api, type SavedWorkflow } from "@/lib/api-client";
import type { Project, ProjectRepositoryInfo } from "@/lib/projects-shared";
import {
  buildPayload,
  getInitialValues,
  getLaunchValues,
  getWebhookFields,
  initializesRepository,
} from "@/lib/ticket-launch";

/** The first one that was created and that the user may start, so a copy never takes its place */
async function findWorkflow(): Promise<SavedWorkflow | undefined> {
  const workflows = await api.workflow.getAll();
  return workflows
    .filter(
      ({ nodes, canEdit }) => canEdit !== false && initializesRepository(nodes)
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(0);
}

/**
 * The workflow that reads a repository when it is linked, and how that went
 * for each of the project's repositories
 */
export function useInitialization(
  project: Project,
  repositories: ProjectRepositoryInfo[]
) {
  // null when there is none, undefined while that is not known
  const workflow = useLoad("", async () => ({
    found: (await findWorkflow()) ?? null,
  }));
  const runs = useLoad(repositories.map(({ id }) => id).join(), () =>
    api.project.getRepositoryRuns(project.key, project.connectionId)
  );
  useReloadWhileActive(
    runs.data?.some(isActiveRun) ?? false,
    runs.isLoading,
    runs.reload
  );

  /** Starts the workflow and returns it, or undefined when there is none */
  const initialize = async (repository: ProjectRepositoryInfo) => {
    const found = await findWorkflow();
    if (!found) {
      return;
    }
    const fields = getWebhookFields(found.nodes);
    const values = getLaunchValues({
      project,
      repositories: [repository],
      repository,
      ticket: undefined,
    });
    await api.workflow.execute(
      found.id,
      buildPayload(fields, getInitialValues(fields, values), values)
    );
    await runs.reload();
    return found;
  };

  return {
    workflow: workflow.data?.found,
    reloadWorkflow: workflow.reload,
    runs: new Map(runs.data?.map((run) => [run.repositoryUrl, run])),
    initialize,
  };
}
