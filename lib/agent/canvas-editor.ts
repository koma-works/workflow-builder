"use client";

import type { useStore } from "jotai";
import { api } from "@/lib/api-client";
import { integrationsVersionAtom } from "@/lib/integrations-store";
import { getErrorMessage } from "@/lib/utils";
import {
  currentWorkflowIdAtom,
  currentWorkflowNameAtom,
  edgesAtom,
  isWorkflowOwnerAtom,
  nodesAtom,
  replaceWorkflowAtom,
} from "@/lib/workflow-store";
import type { ChangeWorkflowOutput } from "./agent-shared";
import {
  applyCanvasChanges,
  type Canvas,
  type CanvasChange,
  CanvasChangeError,
  toCanvas,
} from "./canvas-changes";

/** The canvas of this page, as the agent uses it */
export type CanvasEditor = {
  read: () => Canvas | undefined;
  /** Changes the open workflow, or makes a new one and opens it */
  change: (
    workflowId: string,
    changes: CanvasChange[]
  ) => Promise<ChangeWorkflowOutput>;
};

export const NEW_WORKFLOW = "new";

export function createCanvasEditor(
  store: ReturnType<typeof useStore>,
  openPage: (path: string) => void
): CanvasEditor {
  const create = async (
    changes: CanvasChange[]
  ): Promise<ChangeWorkflowOutput> => {
    const { workflow, done, notes } = applyCanvasChanges(
      { name: "Workflow", nodes: [], edges: [] },
      changes
    );
    const { id } = await api.workflow.create({
      ...workflow,
      description: workflow.description ?? "",
    });
    openPage(`/workflows/${id}`);
    return {
      status: "changed",
      workflowId: id,
      workflowName: workflow.name,
      isNew: true,
      done,
      notes,
    };
  };

  const changeOpen = async (
    workflowId: string,
    changes: CanvasChange[]
  ): Promise<ChangeWorkflowOutput> => {
    if (store.get(currentWorkflowIdAtom) !== workflowId) {
      throw new CanvasChangeError(
        "This workflow isn't open. The person has to open it first"
      );
    }
    if (!store.get(isWorkflowOwnerAtom)) {
      throw new CanvasChangeError("The person can't edit this workflow");
    }
    // From the canvas, so changes that aren't saved yet stay
    const { workflow, done, notes } = applyCanvasChanges(
      {
        name: store.get(currentWorkflowNameAtom),
        nodes: store.get(nodesAtom),
        edges: store.get(edgesAtom),
      },
      changes
    );
    const saveError = await store.set(replaceWorkflowAtom, workflow);
    // Looks for connections for the new steps
    store.set(integrationsVersionAtom, (version) => version + 1);
    return {
      status: "changed",
      workflowId,
      workflowName: workflow.name,
      isNew: false,
      done,
      notes: saveError ? [...notes, `Not saved: ${saveError}`] : notes,
    };
  };

  return {
    read: () => {
      const workflowId = store.get(currentWorkflowIdAtom);
      return workflowId
        ? toCanvas(
            workflowId,
            {
              name: store.get(currentWorkflowNameAtom),
              nodes: store.get(nodesAtom),
              edges: store.get(edgesAtom),
            },
            store.get(isWorkflowOwnerAtom)
          )
        : undefined;
    },
    change: async (workflowId, changes) => {
      try {
        return workflowId === NEW_WORKFLOW
          ? await create(changes)
          : await changeOpen(workflowId, changes);
      } catch (error) {
        return { status: "failed", reason: getErrorMessage(error) };
      }
    },
  };
}
