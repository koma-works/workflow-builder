import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import type { Ticket } from "@/lib/projects-shared";
import { cn } from "@/lib/utils";

const TO_DO = "bg-foreground/10 text-muted-foreground";
const IN_PROGRESS = "bg-primary/10 text-link dark:bg-primary/15";
const DONE =
  "bg-green-600/10 text-green-800 dark:bg-green-500/15 dark:text-green-400";

/**
 * Projects name their own statuses, but each status belongs to one of Jira's
 * three categories. Jira sends a category as a name and as a fixed key.
 */
const CATEGORY_COLORS = new Map([
  ["to do", TO_DO],
  ["new", TO_DO],
  ["in progress", IN_PROGRESS],
  ["indeterminate", IN_PROGRESS],
  ["done", DONE],
]);

type JiraStatusBadgeProps = Pick<Ticket, "status"> &
  Partial<Pick<Ticket, "statusCategory">> &
  Omit<ComponentProps<typeof Badge>, "asChild" | "children" | "variant">;

/** A Jira status, colored by its category. Unknown categories are gray. */
export function JiraStatusBadge({
  status,
  statusCategory,
  className,
  ...props
}: JiraStatusBadgeProps) {
  if (!status) {
    return null;
  }

  const colors =
    CATEGORY_COLORS.get(statusCategory?.trim().toLowerCase() ?? "") ?? TO_DO;

  return (
    <Badge
      className={cn("max-w-full rounded", colors, className)}
      title={status}
      variant="secondary"
      {...props}
    >
      <span className="truncate">{status}</span>
    </Badge>
  );
}
