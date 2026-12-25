"use client";

import { useEffect } from "react";
import { useLoad } from "@/hooks/use-load";
import { api } from "@/lib/api-client";
import type { Project, TicketRun } from "@/lib/projects-shared";

const ACTIVE_INTERVAL = 5000;

export function isActiveRun(run: TicketRun | undefined): boolean {
  return run?.status === "running" || run?.status === "pending";
}

/**
 * The newest run of each ticket, by ticket key. Loads again while one of them
 * is running and the browser tab is visible.
 */
export function useTicketRuns(project: Project) {
  const { data, isLoading, reload } = useLoad(
    `${project.connectionId}/${project.key}`,
    () => api.project.getRuns(project.key, project.connectionId)
  );
  const hasActiveRun = data?.some(isActiveRun) ?? false;

  useEffect(() => {
    if (!hasActiveRun || isLoading) {
      return;
    }
    const reloadIfVisible = () => {
      if (!document.hidden) {
        reload();
      }
    };
    const timer = setTimeout(reloadIfVisible, ACTIVE_INTERVAL);
    document.addEventListener("visibilitychange", reloadIfVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", reloadIfVisible);
    };
  }, [hasActiveRun, isLoading, reload]);

  return {
    runs: new Map(data?.map((run) => [run.ticketKey, run])),
    reload,
  };
}
