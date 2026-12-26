"use client";

import { useAtomValue } from "jotai";
import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ApprovalGate } from "@/components/approval-gate";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { api } from "@/lib/api-client";
import {
  type Approval,
  type ApprovalDecision,
  getApprovalRecord,
} from "@/lib/approval-shared";
import { getErrorMessage } from "@/lib/utils";
import { getRelativeTime } from "@/lib/utils/time";
import {
  isExecutingAtom,
  isWorkflowOwnerAtom,
  selectedExecutionIdAtom,
} from "@/lib/workflow-store";

const ACTIVE_INTERVAL = 1500;
const IDLE_INTERVAL = 10_000;
// The next gate must not appear under a finger that just approved this one
const NEXT_GATE_DELAY = 3000;

/** Loads the gates that wait in this workflow, and keeps the shown one */
function useApprovals(workflowId: string, isActive: boolean) {
  const selectedExecutionId = useAtomValue(selectedExecutionIdAtom);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [shownId, setShownId] = useState<string>();
  const shown = approvals.find(({ id }) => id === shownId);
  const isWorking = isActive || shown?.status === "running";

  const load = useCallback(async () => {
    try {
      setApprovals(await api.workflow.getApprovals(workflowId, shownId));
    } catch (error) {
      console.error("Failed to load approvals:", error);
    }
  }, [workflowId, shownId]);

  useEffect(() => {
    const loadIfVisible = () => {
      if (!document.hidden) {
        load();
      }
    };
    loadIfVisible();
    const timer = setInterval(
      loadIfVisible,
      isWorking ? ACTIVE_INTERVAL : IDLE_INTERVAL
    );
    document.addEventListener("visibilitychange", loadIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", loadIfVisible);
    };
  }, [load, isWorking]);

  const others = approvals.filter(
    ({ id, status }) => id !== shownId && status !== "success"
  );
  const nextId = (
    others.find(({ executionId }) => executionId === selectedExecutionId) ??
    others[0]
  )?.id;
  useEffect(() => {
    if (!nextId || (shown && shown.status !== "success")) {
      return;
    }
    const timer = setTimeout(
      () => setShownId(nextId),
      shown ? NEXT_GATE_DELAY : 0
    );
    return () => clearTimeout(timer);
  }, [nextId, shown]);

  return {
    shown,
    otherCount: others.filter(({ status }) => status === "waiting").length,
    close: () => setShownId(undefined),
    load,
  };
}

/** Reads out how the run and its gate are doing */
function useAnnouncements(isExecuting: boolean, shown: Approval | undefined) {
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (isExecuting) {
      setMessage("Working");
    }
  }, [isExecuting]);

  const shownId = shown?.id;
  const status = shown?.status;
  const isDeclined = shown?.outcome?.approvedIds.length === 0;
  useEffect(() => {
    if (!shownId) {
      return;
    }
    if (status === "waiting") {
      setMessage("Needs your approval");
    } else if (status === "running") {
      setMessage("Working");
    } else {
      setMessage(isDeclined ? "Skipped" : "Done");
    }
  }, [shownId, status, isDeclined]);

  return [message, setMessage] as const;
}

/**
 * Shows the approval gate of a paused run, whatever else is open in the
 * editor: at the bottom of the side panel, or of the screen when there is none.
 */
export function ApprovalDock({
  workflowId,
  className,
  style,
  onHeightChange,
}: {
  workflowId: string;
  className: string;
  style?: React.CSSProperties;
  onHeightChange: (height: number) => void;
}) {
  const isExecuting = useAtomValue(isExecutingAtom);
  const canAnswer = useAtomValue(isWorkflowOwnerAtom);
  const isMobile = useIsMobile();
  const { shown, otherCount, close, load } = useApprovals(
    workflowId,
    isExecuting
  );
  const [message, announce] = useAnnouncements(isExecuting, shown);
  const boxRef = useRef<HTMLDivElement>(null);
  const isVisible = canAnswer && shown !== undefined;

  useEffect(() => {
    const box = boxRef.current;
    if (!(isVisible && box)) {
      return;
    }
    const observer = new ResizeObserver(() => onHeightChange(box.offsetHeight));
    observer.observe(box);
    return () => {
      observer.disconnect();
      onHeightChange(0);
    };
  }, [isVisible, onHeightChange]);

  const answer = async (approvalId: string, decision: ApprovalDecision) => {
    try {
      await api.workflow.answerApproval(approvalId, decision);
    } catch (error) {
      toast.error(getErrorMessage(error));
      await load();
      throw error;
    }
    await load();
  };

  return (
    <>
      {/* Always there, because a region that appears with its text isn't read */}
      <output className="sr-only">{message}</output>
      {isVisible && (
        <div
          className={className}
          data-testid="approval-dock"
          ref={boxRef}
          style={style}
        >
          {shown.status === "success" && shown.outcome ? (
            <div className="flex items-center gap-2 text-sm">
              <p className="min-w-0 flex-1 break-words">
                {getApprovalRecord(shown.items, shown.outcome)}
              </p>
              <Button
                aria-label="Close"
                className="size-11 shrink-0"
                onClick={close}
                size="icon"
                type="button"
                variant="ghost"
              >
                <X className="size-4" />
              </Button>
            </div>
          ) : (
            <ApprovalGate
              announce={announce}
              approval={shown}
              context={`Asked ${getRelativeTime(shown.startedAt)}`}
              key={shown.id}
              maxPreviews={isMobile ? 1 : 2}
              onAnswer={(decision) => answer(shown.id, decision)}
            />
          )}
          {otherCount > 0 && (
            <p className="mt-2 text-muted-foreground text-xs">
              {otherCount} more waiting for you
            </p>
          )}
        </div>
      )}
    </>
  );
}
