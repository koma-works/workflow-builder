"use client";

import { useAtomValue, useSetAtom } from "jotai";
import { nanoid } from "nanoid";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import { api } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import { READ_ONLY_MESSAGE } from "@/lib/groups-shared";
import {
  currentWorkflowNameAtom,
  edgesAtom,
  hasSidebarBeenShownAtom,
  isTransitioningFromHomepageAtom,
  nodesAtom,
  resetEditorAtom,
  type WorkflowNode,
} from "@/lib/workflow-store";

// Helper function to create a default trigger node
function createDefaultTriggerNode() {
  return {
    id: nanoid(),
    type: "trigger" as const,
    position: { x: 0, y: 0 },
    data: {
      label: "",
      description: "",
      type: "trigger" as const,
      config: { triggerType: "Manual" },
      status: "idle" as const,
    },
  };
}

export const NewWorkflow = () => {
  const router = useRouter();
  const { data: session } = useSession();
  const isReadOnlyMember = useIsReadOnlyMember();
  const nodes = useAtomValue(nodesAtom);
  const edges = useAtomValue(edgesAtom);
  const setNodes = useSetAtom(nodesAtom);
  const setCurrentWorkflowName = useSetAtom(currentWorkflowNameAtom);
  const setHasSidebarBeenShown = useSetAtom(hasSidebarBeenShownAtom);
  const setIsTransitioningFromHomepage = useSetAtom(
    isTransitioningFromHomepageAtom
  );
  const resetEditor = useSetAtom(resetEditorAtom);
  const hasCreatedWorkflowRef = useRef(false);
  // False until the nodes of a workflow opened before this page are cleared
  const [isCanvasCleared, setIsCanvasCleared] = useState(false);

  // Reset sidebar animation state when on this page
  useEffect(() => {
    setHasSidebarBeenShown(false);
  }, [setHasSidebarBeenShown]);

  // A member who opens the address directly
  useEffect(() => {
    if (isReadOnlyMember) {
      toast.error(READ_ONLY_MESSAGE);
      router.replace("/");
    }
  }, [isReadOnlyMember, router]);

  // Registration is invite-only, so there is no anonymous fallback anymore
  const ensureSession = useCallback(() => {
    if (!session?.user) {
      toast.error("Sign in to create a workflow");
      return false;
    }
    return true;
  }, [session]);

  // Handler to add the first node (replaces the "add" node)
  const handleAddNode = useCallback(() => {
    const newNode: WorkflowNode = createDefaultTriggerNode();
    // Replace all nodes (removes the "add" node)
    setNodes([newNode]);
  }, [setNodes]);

  // Initialize with a temporary "add" node on mount
  useEffect(() => {
    const addNodePlaceholder: WorkflowNode = {
      id: "add-node-placeholder",
      type: "add",
      position: { x: 0, y: 0 },
      data: {
        label: "",
        type: "add",
        onClick: handleAddNode,
      },
      draggable: false,
      selectable: false,
    };
    resetEditor();
    setNodes([addNodePlaceholder]);
    setCurrentWorkflowName("New Workflow");
    hasCreatedWorkflowRef.current = false;
    setIsCanvasCleared(true);
  }, [resetEditor, setNodes, setCurrentWorkflowName, handleAddNode]);

  // Create workflow when first real node is added
  useEffect(() => {
    if (!isCanvasCleared) {
      return;
    }

    const createWorkflowAndRedirect = async () => {
      // Filter out the placeholder "add" node
      const realNodes = nodes.filter((node) => node.type !== "add");

      // Only create when we have at least one real node and haven't created a workflow yet
      if (realNodes.length === 0 || hasCreatedWorkflowRef.current) {
        return;
      }
      if (!ensureSession()) {
        return;
      }
      hasCreatedWorkflowRef.current = true;

      try {
        // Create workflow with all real nodes
        const newWorkflow = await api.workflow.create({
          name: "Workflow",
          description: "",
          nodes: realNodes,
          edges,
        });

        // Set flags to indicate we're coming from this page (for sidebar animation)
        sessionStorage.setItem("animate-sidebar", "true");
        setIsTransitioningFromHomepage(true);

        // Redirect to the workflow page
        console.log("[New Workflow] Navigating to workflow page");
        router.replace(`/workflows/${newWorkflow.id}`);
      } catch (error) {
        console.error("Failed to create workflow:", error);
        toast.error("Failed to create workflow");
      }
    };

    createWorkflowAndRedirect();
  }, [
    isCanvasCleared,
    nodes,
    edges,
    router,
    ensureSession,
    setIsTransitioningFromHomepage,
  ]);

  // Canvas and toolbar are rendered by PersistentCanvas in the layout
  return null;
};
