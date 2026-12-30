import { useCallback, useEffect, useRef, useState } from "react";
import { growPage } from "./changes";
import type { DiagramData } from "./format";

const MAX_STEPS = 100;

type History = {
  past: DiagramData[];
  present: DiagramData;
  future: DiagramData[];
  /** Changes in a row with the same tag are undone together, such as typing */
  tag: string | null;
};

export type Commit = (next: DiagramData, tag?: string) => void;

/** The edited diagram with undo and redo */
export function useHistory(
  initial: DiagramData,
  onChange: (diagram: DiagramData) => void
) {
  const [history, setHistory] = useState<History>({
    past: [],
    present: initial,
    future: [],
    tag: null,
  });
  // Shown while something is dragged, not a step to undo yet
  const [draft, setDraft] = useState<DiagramData | null>(null);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  const { present } = history;
  const reported = useRef(present);
  useEffect(() => {
    if (reported.current !== present) {
      reported.current = present;
      onChangeRef.current(present);
    }
  }, [present]);

  const commit: Commit = useCallback((next, tag) => {
    setDraft(null);
    setHistory((current) => {
      const isSameStep = tag !== undefined && tag === current.tag;
      return {
        past: isSameStep
          ? current.past
          : [...current.past, current.present].slice(-MAX_STEPS),
        present: growPage(next),
        future: [],
        tag: tag ?? null,
      };
    });
  }, []);

  const undo = useCallback(() => {
    setDraft(null);
    setHistory((current) => {
      const previous = current.past.at(-1);
      return previous
        ? {
            past: current.past.slice(0, -1),
            present: previous,
            future: [current.present, ...current.future],
            tag: null,
          }
        : current;
    });
  }, []);

  const redo = useCallback(() => {
    setDraft(null);
    setHistory((current) => {
      const [next, ...future] = current.future;
      return next
        ? {
            past: [...current.past, current.present],
            present: next,
            future,
            tag: null,
          }
        : current;
    });
  }, []);

  return {
    /** The last finished change */
    saved: present,
    /** What to show, including a drag that isn't finished */
    diagram: draft ?? present,
    preview: setDraft,
    commit,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}
