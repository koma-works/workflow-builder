"use client";

import { useEffect, useMemo, useState } from "react";
import { GroupLogo } from "@/components/overlays/groups-overlay";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSession } from "@/lib/auth-client";

const PERSONAL = "personal";

/**
 * Who a new connection or API key belongs to: the user, or one of the groups
 * they manage. Defaults to the active group when the user manages it.
 * Returns the chosen group id, or null for personal.
 */
export function useOwnerChoice() {
  const { data: session } = useSession();
  const managedGroups = useMemo(
    () =>
      (session?.groups ?? []).filter(
        (g) => g.role === "owner" || g.role === "admin"
      ),
    [session?.groups]
  );
  const defaultGroupId = managedGroups.some(
    (g) => g.id === session?.activeGroupId
  )
    ? (session?.activeGroupId ?? null)
    : null;

  const [groupId, setGroupId] = useState<string | null>(defaultGroupId);
  const [touched, setTouched] = useState(false);

  // Session loads asynchronously; follow the default until the user picks
  useEffect(() => {
    if (!touched) {
      setGroupId(defaultGroupId);
    }
  }, [defaultGroupId, touched]);

  return {
    groupId,
    managedGroups,
    setGroupId: (value: string | null) => {
      setTouched(true);
      setGroupId(value);
    },
  };
}

type OwnerSelectProps = {
  id: string;
  label?: string;
  hint?: string;
  choice: ReturnType<typeof useOwnerChoice>;
};

export function OwnerSelect({
  id,
  label = "Belongs to",
  hint,
  choice,
}: OwnerSelectProps) {
  // Nothing to choose without groups the user manages
  if (choice.managedGroups.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        onValueChange={(value) =>
          choice.setGroupId(value === PERSONAL ? null : value)
        }
        value={choice.groupId ?? PERSONAL}
      >
        <SelectTrigger className="w-full" id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={PERSONAL}>Only me (personal)</SelectItem>
          {choice.managedGroups.map((group) => (
            <SelectItem key={group.id} value={group.id}>
              <span className="flex items-center gap-2">
                <GroupLogo className="size-4" group={group} />
                {group.name}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  );
}
