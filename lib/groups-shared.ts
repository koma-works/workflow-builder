// Shared (client and server) helpers and types for groups

export type GroupRole = "owner" | "admin" | "member";

/** Shown and returned when a member tries to change or run a workflow */
export const READ_ONLY_MESSAGE =
  "Members can only view this group's workflows and runs. Ask a group owner or admin for access.";

export type GroupSummary = {
  id: string;
  name: string;
  role: GroupRole;
  logoUrl: string | null;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
};

// Group as included in the get-session response
export type SessionGroup = {
  id: string;
  name: string;
  role: GroupRole;
  logoUrl: string | null;
};

export type GroupMemberInfo = {
  userId: string;
  name: string | null;
  email: string | null;
  image: string | null;
  role: GroupRole;
  joinedAt: string;
};

export type GroupDetails = GroupSummary & {
  members: GroupMemberInfo[];
  // Only present for owners and admins
  inviteUrl?: string;
};

export type InviteInfo = {
  groupName: string;
  logoUrl: string | null;
  memberCount: number;
};

export function groupLogoUrl(groupId: string, updatedAt: Date | string) {
  const version = new Date(updatedAt).getTime();
  return `/api/groups/${groupId}/logo?v=${version}`;
}

const TRAILING_SLASH = /\/$/;

export function inviteUrlFor(origin: string, token: string) {
  return `${origin.replace(TRAILING_SLASH, "")}/invite/${token}`;
}
