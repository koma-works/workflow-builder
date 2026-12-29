import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import type { OverviewWorkflow } from "@/lib/overview-shared";
import { cn } from "@/lib/utils";
import { getRelativeTime } from "@/lib/utils/time";

const STATUS = {
  pending: { label: "Running", dot: "bg-primary", text: "text-link" },
  running: { label: "Running", dot: "bg-primary", text: "text-link" },
  waiting: {
    label: "Waiting for you",
    dot: "bg-warning",
    text: "text-warning",
  },
  success: {
    label: "Succeeded",
    dot: "bg-green-600",
    text: "text-foreground",
  },
  error: {
    label: "Failed",
    dot: "bg-destructive",
    text: "text-destructive",
  },
  cancelled: {
    label: "Cancelled",
    dot: "bg-muted-foreground",
    text: "text-muted-foreground",
  },
};

export function ActiveDot() {
  return (
    <span aria-hidden="true" className="relative flex size-2 shrink-0">
      <span className="absolute inset-0 rounded-full bg-primary motion-safe:animate-ping" />
      <span className="relative size-2 rounded-full bg-primary" />
    </span>
  );
}

/** Whether the workflow is running, otherwise how its last run ended */
export function RunStatus({
  run,
  activeRunCount,
}: Pick<OverviewWorkflow, "run" | "activeRunCount">) {
  const isReadOnlyMember = useIsReadOnlyMember();
  if (!run) {
    return <span className="text-muted-foreground text-sm">Not run yet</span>;
  }

  const isActive = activeRunCount > 0;
  const { label, dot, text } = STATUS[run.status];
  const time = isActive ? run.startedAt : (run.completedAt ?? run.startedAt);
  const details = [
    isActive
      ? `Started ${getRelativeTime(time)}`
      : getRelativeTime(time).replace("just now", "Just now"),
    ...(run.stepName ? [`Only ${run.stepName}`] : []),
  ].join(", ");

  return (
    <div>
      <p className={cn("flex items-center gap-2 font-medium text-sm", text)}>
        {isActive && run.status !== "waiting" ? (
          <ActiveDot />
        ) : (
          <span
            aria-hidden="true"
            className={cn("size-2 shrink-0 rounded-full", dot)}
          />
        )}
        {run.status === "waiting" && isReadOnlyMember
          ? "Waiting for approval"
          : label}
        {activeRunCount > 1 && ` (${activeRunCount} runs)`}
      </p>
      <p
        className="truncate pl-4 text-muted-foreground text-xs"
        title={new Date(time).toLocaleString()}
      >
        {details}
      </p>
    </div>
  );
}
