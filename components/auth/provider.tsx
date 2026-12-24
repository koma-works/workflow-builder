"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useSession } from "@/lib/auth-client";
import { Session, User } from "better-auth/types";
import { SessionGroup } from "@/lib/groups-shared";

export const AuthContext = createContext<
{ session?: Session | null, 
  groups?: SessionGroup[] | null, 
  user?: User | null,
  activeGroup?: SessionGroup | null,
 }>({ session: null, groups: null, user: null });

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: session } = useSession();

  return <AuthContext.Provider value={{ session: session?.session, groups: session?.groups, user: session?.user ?? null, activeGroup: session?.groups?.find((group) => group.id === session?.activeGroupId) ?? null }}>{children}</AuthContext.Provider>;
}

export function useIsAuthenticated() {
  const { user } = useContext(AuthContext);
  return user !== null;
}

export function useActiveGroup() {
  const { activeGroup } = useContext(AuthContext);
  return activeGroup ?? null;
}