"use client";

import { useSession } from "@/lib/auth-client";

/**
 * Whether the user can only look at the workflows of the group they are working
 * in. The server checks it too, this hides what it would refuse.
 */
export function useIsReadOnlyMember(): boolean {
  const { data: session } = useSession();
  return (
    session?.groups.some(
      ({ id, role }) => id === session.activeGroupId && role === "member"
    ) ?? false
  );
}
