"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import { ApprovalGate } from "@/components/approval-gate";
import { JobStatus, type JobStatusKind } from "@/components/autonomy-dial";
import { RunStatus } from "@/components/overview/run-status";
import { LoadState } from "@/components/projects/load-state";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/hooks/use-load";
import { useIsMobile } from "@/hooks/use-mobile";
import { isActiveRun, useReloadWhileActive } from "@/hooks/use-ticket-runs";
import { type AgentChat, isOpenStart } from "@/lib/agent/agent-chat-store";
import type { StartWorkflowPart } from "@/lib/agent/agent-shared";
import { getStartItem } from "@/lib/agent/start-request";
import { ApiError, api } from "@/lib/api-client";
import type {
  Approval,
  ApprovalDecision,
  ApprovalItem,
} from "@/lib/approval-shared";
import { getErrorMessage } from "@/lib/utils";

type StartOutput = NonNullable<StartWorkflowPart["output"]>;
type StartedRun = Extract<StartOutput, { status: "started" }>;

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border bg-card p-4">{children}</div>;
}

/** Null when the workflow doesn't exist for this person */
async function loadStartItem(
  part: StartWorkflowPart
): Promise<ApprovalItem | null> {
  try {
    const workflow = await api.workflow.getById(part.input?.workflowId ?? "");
    return getStartItem(part.toolCallId, workflow, part.input?.input ?? {});
  } catch (error) {
    if (error instanceof ApiError && [403, 404].includes(error.status)) {
      return null;
    }
    throw error;
  }
}

/** Asks for a yes to everything the agent wants to start at once */
function StartGate({
  parts,
  chat,
  announce,
}: {
  parts: StartWorkflowPart[];
  chat: AgentChat;
  announce: (message: string) => void;
}) {
  const isMobile = useIsMobile();
  const { data, error, isLoading, reload } = useLoad("", () =>
    Promise.all(
      parts.map(async (part) => ({
        id: part.toolCallId,
        item: await loadStartItem(part),
      }))
    )
  );
  const items = data?.flatMap(({ item }) => item ?? []) ?? [];

  useEffect(() => {
    for (const { id, item } of data ?? []) {
      if (!item) {
        chat.failStart(id, "This workflow doesn't exist");
      }
    }
    if (data?.some(({ item }) => item)) {
      announce("Needs your approval");
    }
  }, [data, chat, announce]);

  if (!data) {
    return (
      <Card>
        <LoadState error={isLoading ? null : error} onRetry={reload} />
      </Card>
    );
  }
  if (items.length === 0) {
    return null;
  }

  const answer = async (decision: ApprovalDecision) => {
    try {
      await chat.answerStarts(decision, "person");
    } catch (answerError) {
      toast.error(getErrorMessage(answerError));
      throw answerError;
    }
  };
  return (
    <Card>
      <ApprovalGate
        announce={announce}
        approval={{
          id: parts[0].toolCallId,
          executionId: "",
          status: "waiting",
          items,
          outcome: null,
          startedAt: "",
        }}
        context="Asked by the agent"
        maxPreviews={isMobile ? 1 : 2}
        onAnswer={answer}
      />
    </Card>
  );
}

async function loadRun({ runId }: StartedRun, workflowId: string) {
  const run = await api.workflow.getExecutionStatus(runId);
  const isWaiting = run.nodeStatuses.some(({ status }) => status === "waiting");
  const approvals = isWaiting
    ? await api.workflow.getApprovals(workflowId)
    : [];
  return {
    run: { ...run, status: isWaiting ? ("waiting" as const) : run.status },
    approval: approvals.find(
      ({ executionId, status }) => executionId === runId && status === "waiting"
    ),
  };
}

function getJobStatus(output: StartedRun, isWaiting: boolean): JobStatusKind {
  if (isWaiting) {
    return "waiting";
  }
  return output.startedBy === "agent" ? "alone" : "approved";
}

/** A run that the agent started. Also asks when the run itself needs a yes */
function RunCard({
  workflowId,
  output,
  announce,
  onAsk,
}: {
  workflowId: string;
  output: StartedRun;
  announce: (message: string) => void;
  onAsk: (question: string) => void;
}) {
  const isMobile = useIsMobile();
  const { data, error, isLoading, reload } = useLoad(output.runId, () =>
    loadRun(output, workflowId)
  );
  // Until the first answer, the run counts as running
  const run = data?.run ?? {
    status: "running" as const,
    startedAt: output.startedAt,
    completedAt: null,
    error: null,
  };
  const isActive = isActiveRun(run);
  useReloadWhileActive(isActive, isLoading, reload);

  const answer = useCallback(
    async (approval: Approval, decision: ApprovalDecision) => {
      try {
        await api.workflow.answerApproval(approval.id, decision);
      } catch (answerError) {
        toast.error(getErrorMessage(answerError));
        await reload();
        throw answerError;
      }
      await reload();
    },
    [reload]
  );

  const approval = data?.approval;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <Link
            className="flex items-center gap-1.5 font-medium text-sm hover:underline"
            href={`/workflows/${workflowId}`}
          >
            <span className="truncate">{output.workflowName}</span>
            <ExternalLink
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          </Link>
          <div className="mt-1">
            <RunStatus
              activeRunCount={isActive ? 1 : 0}
              run={{ ...run, stepName: null }}
            />
          </div>
        </div>
        <JobStatus status={getJobStatus(output, run.status === "waiting")} />
      </div>
      {error && (
        <p className="mt-2 text-muted-foreground text-sm" role="alert">
          The status couldn't be loaded.{" "}
          <button className="underline" onClick={reload} type="button">
            Try again
          </button>
        </p>
      )}
      {run.status === "error" && (
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3">
          <p className="line-clamp-3 min-w-0 flex-1 break-words text-muted-foreground text-sm">
            {run.error ?? "A step failed"}
          </p>
          <Button
            onClick={() =>
              onAsk(
                `Why did the run of ${output.workflowName} that you started fail?`
              )
            }
            size="sm"
            variant="outline"
          >
            Ask why
          </Button>
        </div>
      )}
      {approval && (
        <div className="mt-3 border-t pt-3">
          <ApprovalGate
            announce={announce}
            approval={approval}
            context="Asked by the run"
            key={approval.id}
            maxPreviews={isMobile ? 1 : 2}
            onAnswer={(decision) => answer(approval, decision)}
          />
        </div>
      )}
    </Card>
  );
}

/** Workflows the agent asked to start together, before and after the answer */
export function StartedWorkflows({
  parts,
  chat,
  isLive,
  announce,
  onAsk,
}: {
  parts: StartWorkflowPart[];
  chat: AgentChat;
  /** More calls can still come, so the question isn't complete */
  isLive: boolean;
  announce: (message: string) => void;
  onAsk: (question: string) => void;
}) {
  const open = parts.filter(isOpenStart);
  const openKey = open.map(({ toolCallId }) => toolCallId).join();

  return (
    <div className="space-y-3">
      {parts.map((part) => {
        if (part.state !== "output-available") {
          return null;
        }
        const { output, input, toolCallId } = part;
        if (output.status === "started") {
          return (
            <RunCard
              announce={announce}
              key={toolCallId}
              onAsk={onAsk}
              output={output}
              workflowId={input.workflowId}
            />
          );
        }
        return (
          <p className="text-muted-foreground text-sm" key={toolCallId}>
            {output.status === "failed"
              ? `Couldn't start: ${output.reason}`
              : "Not started"}
          </p>
        );
      })}
      {open.length > 0 && !isLive && (
        <StartGate announce={announce} chat={chat} key={openKey} parts={open} />
      )}
    </div>
  );
}
