"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { Overview } from "@/lib/overview-shared";

const ACTIVE_INTERVAL = 5000;
const IDLE_INTERVAL = 20_000;

function hasActiveRuns({ workflows, groups }: Overview): boolean {
  return [...workflows, ...groups].some((item) => item.activeRunCount > 0);
}

/**
 * Loads the overview and keeps it current: often while something runs, rarely
 * otherwise, and not at all while the browser tab is hidden. Loads again at
 * once when refreshKey changes.
 */
export function useOverview(refreshKey: string) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [hasError, setHasError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey and attempt only trigger a new load
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isLoading = false;
    let isStopped = false;

    const scheduleNext = (interval: number) => {
      if (!(isStopped || document.hidden)) {
        timer = setTimeout(load, interval);
      }
    };

    const showResult = (data: Overview | null) => {
      if (isStopped) {
        return;
      }
      if (data) {
        setOverview(data);
      }
      setHasError(!data);
    };

    const load = async () => {
      if (isLoading) {
        return;
      }
      clearTimeout(timer);
      isLoading = true;
      const data = await api.overview.get().catch((error) => {
        console.error("Failed to load overview:", error);
        return null;
      });
      isLoading = false;
      showResult(data);
      scheduleNext(
        data && hasActiveRuns(data) ? ACTIVE_INTERVAL : IDLE_INTERVAL
      );
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearTimeout(timer);
      } else {
        load();
      }
    };

    load();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      isStopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshKey, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  return { overview, hasError, retry };
}
