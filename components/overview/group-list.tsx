"use client";

import { Check } from "lucide-react";
import { GroupLogo, GroupsOverlay } from "@/components/overlays/groups-overlay";
import { useOverlay } from "@/components/overlays/overlay-provider";
import { Button } from "@/components/ui/button";
import { useSwitchGroup } from "@/hooks/use-switch-group";
import type { OverviewGroup } from "@/lib/overview-shared";
import { cn } from "@/lib/utils";
import { ActiveDot } from "./run-status";

function pluralize(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function GroupList({
  groups,
  activeGroupId,
}: {
  groups: OverviewGroup[];
  activeGroupId: string | null;
}) {
  const { open: openOverlay } = useOverlay();
  const switchGroup = useSwitchGroup();

  return (
    <section aria-labelledby="groups-heading">
      <div className="mb-3 flex h-8 items-center justify-between">
        <h2 className="font-semibold" id="groups-heading">
          Groups
        </h2>
        {groups.length > 0 && (
          <Button
            onClick={() => openOverlay(GroupsOverlay)}
            size="sm"
            variant="ghost"
          >
            Manage
          </Button>
        )}
      </div>

      {groups.length === 0 ? (
        <div className="rounded-lg border border-dashed p-4">
          <p className="mb-4 text-muted-foreground text-sm">
            Create a group to share workflows and connections with other people.
          </p>
          <Button
            onClick={() => openOverlay(GroupsOverlay)}
            size="sm"
            variant="outline"
          >
            Set up a group
          </Button>
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {groups.map((group) => {
            const isActive = group.id === activeGroupId;
            return (
              <li key={group.id}>
                <button
                  aria-pressed={isActive}
                  className={cn(
                    "flex w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    isActive && "bg-accent/60"
                  )}
                  onClick={() => switchGroup(group)}
                  type="button"
                >
                  <GroupLogo className="size-8 text-sm" group={group} />
                  <span className="flex-1">
                    <span className="block truncate font-medium text-sm">
                      {group.name}
                    </span>
                    <span className="block text-muted-foreground text-xs">
                      {pluralize(group.workflowCount, "workflow")},{" "}
                      {pluralize(group.memberCount, "member")}
                    </span>
                    {group.activeRunCount > 0 && (
                      <span className="mt-1 flex items-center gap-2 text-link text-xs">
                        <ActiveDot />
                        {group.activeRunCount} running
                      </span>
                    )}
                  </span>
                  {isActive && (
                    <Check aria-hidden="true" className="size-4 shrink-0" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
