import { useAtomValue } from "jotai";
import { READ_ONLY_MESSAGE } from "@/lib/groups-shared";
import { canViewRunsAtom } from "@/lib/workflow-store";

/** Says why the open workflow can't be changed */
export function ReadOnlyNote() {
  const isInGroup = useAtomValue(canViewRunsAtom);
  return (
    <div className="rounded-lg border border-muted bg-muted/30 p-3">
      <p className="text-muted-foreground text-sm">
        {isInGroup
          ? READ_ONLY_MESSAGE
          : "You are viewing a public workflow. Duplicate it to make changes."}
      </p>
    </div>
  );
}
