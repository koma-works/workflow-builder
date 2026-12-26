"use client";

import { useSession } from "@/lib/auth-client";

/** In a group, only its owner adds workflows, as on the overview */
export function useCanAddWorkflows(): boolean {
  const { data: session } = useSession();
  return (
    !session?.activeGroupId ||
    session.groups.some(
      ({ id, role }) => id === session.activeGroupId && role === "owner"
    )
  );
}
