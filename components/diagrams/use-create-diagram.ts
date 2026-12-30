"use client";

import type { DiagramData } from "@komaworks/diagram-editor/format";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { getErrorMessage } from "@/lib/utils";

/** Saves a new diagram and opens it */
export function useCreateDiagram() {
  const router = useRouter();
  const [isCreating, setIsCreating] = useState(false);

  const create = async (diagram: DiagramData) => {
    setIsCreating(true);
    try {
      const { id } = await api.diagram.create(diagram);
      router.push(`/diagrams/${id}`);
    } catch (error) {
      toast.error(getErrorMessage(error));
      setIsCreating(false);
    }
  };

  return { create, isCreating };
}
