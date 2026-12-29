"use client";

import { Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api-client";
import type { GroupSummary } from "@/lib/groups-shared";
import { GroupLogo } from "./groups-overlay";
import { Overlay } from "./overlay";
import { useOverlay } from "./overlay-provider";

type ShareGroupsOverlayProps = {
  overlayId: string;
  kind: "workflow" | "integration";
  resourceId: string;
  resourceName?: string;
  onSaved?: (groupIds: string[]) => void;
};

/**
 * Choose which of your groups a workflow or connection is shared with.
 */
export function ShareGroupsOverlay({
  overlayId,
  kind,
  resourceId,
  resourceName,
  onSaved,
}: ShareGroupsOverlayProps) {
  const { pop } = useOverlay();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    const load = async () => {
      try {
        const [allGroups, current] = await Promise.all([
          api.group.getAll(),
          kind === "workflow"
            ? api.group.getWorkflowGroups(resourceId)
            : api.group.getIntegrationGroups(resourceId),
        ]);
        // Members can't change which workflows a group has
        setGroups(
          kind === "workflow"
            ? allGroups.filter(({ role }) => role !== "member")
            : allGroups
        );
        setSelected(new Set(current.groupIds));
      } catch (error) {
        console.error("Failed to load sharing:", error);
        toast.error("Failed to load groups");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [kind, resourceId]);

  const toggle = (groupId: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(groupId);
      } else {
        next.delete(groupId);
      }
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const groupIds = groups.map((g) => g.id).filter((id) => selected.has(id));
      const result =
        kind === "workflow"
          ? await api.group.setWorkflowGroups(resourceId, groupIds)
          : await api.group.setIntegrationGroups(resourceId, groupIds);
      onSaved?.(result.groupIds);
      toast.success("Sharing updated");
      pop();
    } catch (error) {
      console.error("Failed to update sharing:", error);
      toast.error(
        error instanceof Error ? error.message : "Failed to update sharing"
      );
    } finally {
      setSaving(false);
    }
  };

  const noun = kind === "workflow" ? "workflow" : "connection";
  const explanation =
    kind === "workflow"
      ? "Members of the selected groups can open this workflow and see its runs. Their owners and admins can also edit and run it."
      : "Members of the selected groups can use this connection in their workflows. They can't see or change its credentials.";

  return (
    <Overlay
      actions={[
        { label: "Cancel", variant: "outline", onClick: pop },
        {
          label: "Save",
          onClick: handleSave,
          loading: saving,
          disabled: loading,
        },
      ]}
      overlayId={overlayId}
      title={resourceName ? `Share "${resourceName}"` : `Share ${noun}`}
    >
      <p className="-mt-2 mb-4 text-muted-foreground text-sm">{explanation}</p>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Spinner />
        </div>
      )}

      {!loading && groups.length === 0 && (
        <div className="py-8 text-center text-muted-foreground text-sm">
          <Users className="mx-auto mb-2 size-8 opacity-50" />
          <p>
            {kind === "workflow"
              ? "You don't own or administer a group yet. Create one under Groups."
              : "You're not in any groups yet. Create one under Groups."}
          </p>
        </div>
      )}

      {!loading && groups.length > 0 && (
        <div className="space-y-1">
          {groups.map((group) => (
            <label
              className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/50"
              htmlFor={`share-${group.id}`}
              key={group.id}
            >
              <Checkbox
                checked={selected.has(group.id)}
                id={`share-${group.id}`}
                onCheckedChange={(checked) =>
                  toggle(group.id, checked === true)
                }
              />
              <GroupLogo group={group} />
              <span className="font-medium text-sm">{group.name}</span>
              <span className="ml-auto text-muted-foreground text-xs">
                {group.memberCount}{" "}
                {group.memberCount === 1 ? "member" : "members"}
              </span>
            </label>
          ))}
        </div>
      )}
    </Overlay>
  );
}
