"use client";

import type { DiagramData } from "@komaworks/diagram-editor/format";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/api-client";
import type { SavedDiagram } from "@/lib/diagrams-shared";
import { getErrorMessage } from "@/lib/utils";

const SAVE_DELAY = 800;

export type SaveState =
  | { status: "saved" | "saving" }
  /** Someone else saved it first. Saving stops, so nothing is overwritten. */
  | { status: "conflict" }
  | { status: "error"; message: string };

/** Saves changes shortly after they are made, one request at a time */
export function useAutosave(saved: SavedDiagram) {
  const [state, setState] = useState<SaveState>({ status: "saved" });
  const version = useRef(saved.updatedAt);
  const pending = useRef<DiagramData | null>(null);
  const isSaving = useRef(false);
  const hasConflict = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const saveNext = useCallback(
    async (diagram: DiagramData) => {
      pending.current = null;
      try {
        const { updatedAt } = await api.diagram.update(
          saved.id,
          diagram,
          version.current
        );
        version.current = updatedAt;
      } catch (error) {
        // Keep it for the next try, unless there is a newer change
        pending.current ??= diagram;
        throw error;
      }
    },
    [saved.id]
  );

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (isSaving.current || hasConflict.current) {
      return;
    }
    isSaving.current = true;
    try {
      while (pending.current) {
        await saveNext(pending.current);
      }
      setState({ status: "saved" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        hasConflict.current = true;
        setState({ status: "conflict" });
      } else {
        setState({ status: "error", message: getErrorMessage(error) });
      }
    } finally {
      isSaving.current = false;
    }
  }, [saveNext]);

  const save = useCallback(
    (diagram: DiagramData) => {
      pending.current = diagram;
      if (hasConflict.current) {
        return;
      }
      setState({ status: "saving" });
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY);
    },
    [flush]
  );

  /** For a diagram that is about to be deleted */
  const cancel = useCallback(() => {
    clearTimeout(timer.current);
    pending.current = null;
  }, []);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current || isSaving.current) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      // Another page of the app was opened
      flush();
    };
  }, [flush]);

  return { state, save, retry: flush, cancel };
}
