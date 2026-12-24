"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";

/** Switches the group the user is working in */
export function useSwitchGroup() {
  const { data: session, refetch } = useSession();

  return useCallback(
    async (group: { id: string; name: string }) => {
      if (group.id === session?.activeGroupId) {
        return;
      }
      try {
        await api.group.setActive(group.id);
        await refetch();
        toast.success(`Switched to ${group.name}`);
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Failed to switch group"
        );
      }
    },
    [session?.activeGroupId, refetch]
  );
}
