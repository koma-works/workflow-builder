import { Check, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Spinner } from "@/components/ui/spinner";
import type { ChangeWorkflowPart } from "@/lib/agent/agent-shared";

/** What the agent does, or did, to the workflow on the canvas */
export function WorkflowChange({
  part,
  isActive,
}: {
  part: ChangeWorkflowPart;
  /** The change is being written or made */
  isActive: boolean;
}) {
  if (part.state === "input-streaming" || part.state === "input-available") {
    const count = part.input?.changes?.length ?? 0;
    return isActive ? (
      <p className="flex items-center gap-2 text-muted-foreground text-sm">
        <Spinner aria-hidden role="presentation" />
        {count > 1
          ? `Working on the workflow, ${count} changes so far`
          : "Working on the workflow"}
      </p>
    ) : null;
  }
  const output = part.state === "output-available" ? part.output : null;
  if (output?.status !== "changed") {
    return (
      <p className="text-muted-foreground text-sm">
        {output?.status === "declined"
          ? "The workflow wasn't changed"
          : "This change to the workflow didn't work"}
      </p>
    );
  }
  return (
    <div className="rounded-lg border bg-card p-4 text-sm">
      <p className="font-medium">
        {output.isNew ? "Made" : "Changed"}{" "}
        <Link
          className="hover:underline"
          href={`/workflows/${output.workflowId}`}
        >
          {output.workflowName}
        </Link>
      </p>
      <ul className="mt-2 space-y-1 text-muted-foreground">
        {output.done.map((line, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the list never changes
          <li className="flex gap-2" key={index}>
            <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 break-words">{line}</span>
          </li>
        ))}
        {output.notes.map((note) => (
          <li className="flex gap-2 text-foreground" key={note}>
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <span className="min-w-0 break-words">{note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
