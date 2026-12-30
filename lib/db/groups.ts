import "server-only";

import { randomBytes } from "node:crypto";
import {
  and,
  count,
  eq,
  inArray,
  isNull,
  ne,
  notInArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { CURRENT_WORKFLOW_NAME } from "../constants";
import type { GroupRole } from "../groups-shared";
import { db } from "./index";
import {
  diagrams,
  groupMembers,
  groups,
  integrationGroups,
  integrations,
  users,
  workflowGroups,
  workflows,
} from "./schema";

export const INVITE_COOKIE_NAME = "wb_invite_token";
export const MAX_LOGO_BYTES = 512 * 1024;
export const ALLOWED_LOGO_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/svg+xml",
] as const;

export function generateInviteToken(): string {
  return randomBytes(24).toString("base64url");
}

export function canManageGroup(role: GroupRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

// ---------------------------------------------------------------------------
// Groups and memberships
// ---------------------------------------------------------------------------

export async function getUserGroupIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId));
  return rows.map((r) => r.groupId);
}

export async function getMembership(
  groupId: string,
  userId: string
): Promise<GroupRole | null> {
  const [row] = await db
    .select({ role: groupMembers.role })
    .from(groupMembers)
    .where(
      and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId))
    )
    .limit(1);
  return row?.role ?? null;
}

export async function listGroupsForUser(userId: string) {
  const rows = await db
    .select({
      id: groups.id,
      name: groups.name,
      hasLogo: sql<boolean>`${groups.logoData} is not null`,
      role: groupMembers.role,
      createdAt: groups.createdAt,
      updatedAt: groups.updatedAt,
      memberCount: sql<number>`(select count(*)::int from ${groupMembers} gm where gm.group_id = ${groups.id})`,
    })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(eq(groupMembers.userId, userId))
    .orderBy(groups.name);
  return rows;
}

export async function getGroupById(groupId: string) {
  const [group] = await db
    .select()
    .from(groups)
    .where(eq(groups.id, groupId))
    .limit(1);
  return group ?? null;
}

export async function getGroupByInviteToken(token: string) {
  if (!token) {
    return null;
  }
  const [group] = await db
    .select()
    .from(groups)
    .where(eq(groups.inviteToken, token))
    .limit(1);
  return group ?? null;
}

export async function listGroupMembers(groupId: string) {
  return await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      image: users.image,
      role: groupMembers.role,
      joinedAt: groupMembers.createdAt,
    })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(eq(groupMembers.groupId, groupId))
    .orderBy(groupMembers.createdAt);
}

// ---------------------------------------------------------------------------
// Active group
// ---------------------------------------------------------------------------

/**
 * The group the user is working in: the stored choice while they're still a
 * member, otherwise their first group (by name). Null when they have none.
 */
export async function resolveActiveGroupId(
  userId: string,
  memberGroupIds?: string[]
): Promise<string | null> {
  const [row] = await db
    .select({ activeGroupId: users.activeGroupId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const ids =
    memberGroupIds ?? (await listGroupsForUser(userId)).map((g) => g.id);
  const stored = row?.activeGroupId;
  if (stored && ids.includes(stored)) {
    return stored;
  }
  return ids[0] ?? null;
}

export async function setActiveGroup(userId: string, groupId: string | null) {
  await db
    .update(users)
    .set({ activeGroupId: groupId })
    .where(eq(users.id, userId));
}

/**
 * Put a workflow into the user's active group, if they have one.
 */
export async function addWorkflowToActiveGroup(
  workflowId: string,
  userId: string
) {
  const groupId = await resolveActiveGroupId(userId);
  if (groupId) {
    await db
      .insert(workflowGroups)
      .values({ workflowId, groupId })
      .onConflictDoNothing();
  }
  return groupId;
}

/**
 * SQL condition for the workflow list while working in a group: workflows
 * shared with that group, plus the user's own workflows that aren't in any
 * group yet.
 */
export function activeGroupWorkflowCondition(
  userId: string,
  groupId: string
): SQL {
  const inGroup = db
    .select({ id: workflowGroups.workflowId })
    .from(workflowGroups)
    .where(eq(workflowGroups.groupId, groupId));
  const inAnyGroup = db
    .select({ id: workflowGroups.workflowId })
    .from(workflowGroups);
  return or(
    inArray(workflows.id, inGroup),
    and(eq(workflows.userId, userId), notInArray(workflows.id, inAnyGroup))
  ) as SQL;
}

/**
 * SQL condition for the user's workflow list: every accessible workflow, scoped
 * to the group they're working in if they have one.
 */
export function workflowListCondition(
  userId: string,
  activeGroupId: string | null
): SQL | undefined {
  return and(
    accessibleWorkflowCondition(userId),
    activeGroupId
      ? activeGroupWorkflowCondition(userId, activeGroupId)
      : undefined,
    ne(workflows.name, CURRENT_WORKFLOW_NAME)
  );
}

export async function createGroup(name: string, ownerId: string) {
  return await db.transaction(async (tx) => {
    const [group] = await tx
      .insert(groups)
      .values({
        name,
        inviteToken: generateInviteToken(),
        createdBy: ownerId,
      })
      .returning();
    await tx
      .insert(groupMembers)
      .values({ groupId: group.id, userId: ownerId, role: "owner" });
    // Switch the creator into the new group
    await tx
      .update(users)
      .set({ activeGroupId: group.id })
      .where(eq(users.id, ownerId));
    return group;
  });
}

/**
 * Add a user to a group. Does nothing if they are already a member.
 * Returns true when a new membership was created.
 */
export async function addUserToGroup(
  groupId: string,
  userId: string,
  role: GroupRole = "member"
): Promise<boolean> {
  const inserted = await db
    .insert(groupMembers)
    .values({ groupId, userId, role })
    .onConflictDoNothing()
    .returning();
  return inserted.length > 0;
}

/**
 * Join the group behind an invite token. Returns the group, or null when the
 * token is not valid.
 */
export async function acceptInvite(token: string, userId: string) {
  const group = await getGroupByInviteToken(token);
  if (!group) {
    return null;
  }
  const joined = await addUserToGroup(group.id, userId);
  // Switch into the group the user just accepted an invite to
  await setActiveGroup(userId, group.id);
  return { group, joined };
}

export async function countOwners(groupId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(groupMembers)
    .where(
      and(eq(groupMembers.groupId, groupId), eq(groupMembers.role, "owner"))
    );
  return row?.value ?? 0;
}

export async function countUsers(): Promise<number> {
  const [row] = await db.select({ value: count() }).from(users);
  return row?.value ?? 0;
}

// ---------------------------------------------------------------------------
// Access control for workflows and integrations
// ---------------------------------------------------------------------------

/**
 * SQL condition: workflow is owned by the user or shared with one of the
 * user's groups.
 */
export function accessibleWorkflowCondition(userId: string): SQL {
  const sharedIds = db
    .select({ id: workflowGroups.workflowId })
    .from(workflowGroups)
    .innerJoin(groupMembers, eq(groupMembers.groupId, workflowGroups.groupId))
    .where(eq(groupMembers.userId, userId));
  return or(
    eq(workflows.userId, userId),
    inArray(workflows.id, sharedIds)
  ) as SQL;
}

/**
 * SQL condition: integration is owned by the user or shared with one of the
 * user's groups.
 */
export function accessibleIntegrationCondition(userId: string): SQL {
  const sharedIds = db
    .select({ id: integrationGroups.integrationId })
    .from(integrationGroups)
    .innerJoin(
      groupMembers,
      eq(groupMembers.groupId, integrationGroups.groupId)
    )
    .where(eq(groupMembers.userId, userId));
  const memberOf = db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId));
  return or(
    // Personal connections (and group ones the user created)
    eq(integrations.userId, userId),
    // Personal connections shared with one of the user's groups
    inArray(integrations.id, sharedIds),
    // Connections owned by one of the user's groups
    inArray(integrations.groupId, memberOf)
  ) as SQL;
}

/**
 * SQL condition: connections the user can use while working in a group. Leaves
 * out connections that only belong to their other groups.
 */
export function activeGroupIntegrationCondition(
  userId: string,
  activeGroupId: string | null
): SQL | undefined {
  if (!activeGroupId) {
    return accessibleIntegrationCondition(userId);
  }
  const sharedIds = db
    .select({ id: integrationGroups.integrationId })
    .from(integrationGroups)
    .where(eq(integrationGroups.groupId, activeGroupId));
  return and(
    accessibleIntegrationCondition(userId),
    or(
      eq(integrations.groupId, activeGroupId),
      and(isNull(integrations.groupId), eq(integrations.userId, userId)),
      inArray(integrations.id, sharedIds)
    )
  );
}

/** SQL condition: the connection belongs to the group or is shared with it. */
export function groupIntegrationCondition(groupId: string): SQL {
  const sharedIds = db
    .select({ id: integrationGroups.integrationId })
    .from(integrationGroups)
    .where(eq(integrationGroups.groupId, groupId));
  return or(
    eq(integrations.groupId, groupId),
    inArray(integrations.id, sharedIds)
  ) as SQL;
}

/**
 * Subquery: ids of the groups where the user is an owner or admin.
 */
export function managedGroupIdsQuery(userId: string) {
  return db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .where(
      and(
        eq(groupMembers.userId, userId),
        inArray(groupMembers.role, ["owner", "admin"])
      )
    );
}

/**
 * SQL condition: the user may see and change the connection's credentials.
 * Personal connections: their owner. Group connections: the group's owners
 * and admins.
 */
export function manageableIntegrationCondition(userId: string): SQL {
  return or(
    and(eq(integrations.userId, userId), isNull(integrations.groupId)),
    inArray(integrations.groupId, managedGroupIdsQuery(userId))
  ) as SQL;
}

/**
 * SQL condition: the user may change and run the workflow. In a group that
 * takes an owner or admin, also when a member created the workflow. A workflow
 * that is in no group belongs to its creator.
 */
export function editableWorkflowCondition(userId: string): SQL {
  const inManagedGroup = db
    .select({ id: workflowGroups.workflowId })
    .from(workflowGroups)
    .where(inArray(workflowGroups.groupId, managedGroupIdsQuery(userId)));
  const inAnyGroup = db
    .select({ id: workflowGroups.workflowId })
    .from(workflowGroups);
  return or(
    inArray(workflows.id, inManagedGroup),
    and(eq(workflows.userId, userId), notInArray(workflows.id, inAnyGroup))
  ) as SQL;
}

/**
 * Whether the user may add workflows where they are working now. They land in
 * the active group, where members can only look.
 */
export async function canCreateWorkflows(userId: string): Promise<boolean> {
  const groupId = await resolveActiveGroupId(userId);
  return !groupId || canManageGroup(await getMembership(groupId, userId));
}

/**
 * SQL condition: the user can open the diagram, because it belongs to one of
 * their groups, or to no group and they created it.
 */
export function accessibleDiagramCondition(userId: string): SQL {
  const memberOf = db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId));
  return or(
    inArray(diagrams.groupId, memberOf),
    and(isNull(diagrams.groupId), eq(diagrams.userId, userId))
  ) as SQL;
}

/**
 * SQL condition: the user may change the diagram. Same rule as for workflows:
 * in a group that takes an owner or admin, otherwise its creator.
 */
export function editableDiagramCondition(userId: string): SQL {
  return or(
    inArray(diagrams.groupId, managedGroupIdsQuery(userId)),
    and(isNull(diagrams.groupId), eq(diagrams.userId, userId))
  ) as SQL;
}

/** What someone who can see a workflow may do with it */
export type WorkflowAccess = {
  /** They created it */
  isOwner: boolean;
  /** They may change and run it, not only look at it and its runs */
  canEdit: boolean;
};

/**
 * Returns the workflow together with how the user can access it, or null
 * when the user has no access (public visibility is handled by callers).
 */
export async function getAccessibleWorkflow(
  workflowId: string,
  userId: string
) {
  const [row] = await db
    .select({
      workflow: workflows,
      canEdit: sql<boolean>`${editableWorkflowCondition(userId)}`,
    })
    .from(workflows)
    .where(
      and(eq(workflows.id, workflowId), accessibleWorkflowCondition(userId))
    )
    .limit(1);
  if (!row) {
    return null;
  }
  const { workflow, canEdit } = row;
  const access: WorkflowAccess = {
    isOwner: workflow.userId === userId,
    canEdit,
  };
  return { workflow, access };
}

export async function getWorkflowAccess(
  workflowId: string,
  userId: string | undefined
): Promise<WorkflowAccess | null> {
  if (!userId) {
    return null;
  }
  return (await getAccessibleWorkflow(workflowId, userId))?.access ?? null;
}

// ---------------------------------------------------------------------------
// Sharing
// ---------------------------------------------------------------------------

export async function getWorkflowGroupIds(
  workflowId: string
): Promise<string[]> {
  const rows = await db
    .select({ groupId: workflowGroups.groupId })
    .from(workflowGroups)
    .where(eq(workflowGroups.workflowId, workflowId));
  return rows.map((r) => r.groupId);
}

export async function getIntegrationGroupIds(
  integrationId: string
): Promise<string[]> {
  const rows = await db
    .select({ groupId: integrationGroups.groupId })
    .from(integrationGroups)
    .where(eq(integrationGroups.integrationId, integrationId));
  return rows.map((r) => r.groupId);
}

/**
 * Check that the user is a member of every group in the list. Users can only
 * share with groups they belong to.
 */
export async function userBelongsToAllGroups(
  userId: string,
  groupIds: string[]
): Promise<boolean> {
  if (groupIds.length === 0) {
    return true;
  }
  const memberOf = new Set(await getUserGroupIds(userId));
  return groupIds.every((id) => memberOf.has(id));
}

/** Whether the user is an owner or admin of every group in the list */
export async function userManagesAllGroups(
  userId: string,
  groupIds: string[]
): Promise<boolean> {
  const managed = new Set(
    (await managedGroupIdsQuery(userId)).map(({ id }) => id)
  );
  return groupIds.every((id) => managed.has(id));
}

/**
 * Replace the groups a workflow is shared with. Only groups the acting user
 * manages are touched, because members can't change what a group has.
 */
export async function setWorkflowGroups(
  workflowId: string,
  actingUserId: string,
  groupIds: string[]
) {
  await db.transaction(async (tx) => {
    await tx
      .delete(workflowGroups)
      .where(
        and(
          eq(workflowGroups.workflowId, workflowId),
          inArray(workflowGroups.groupId, managedGroupIdsQuery(actingUserId))
        )
      );
    if (groupIds.length > 0) {
      await tx
        .insert(workflowGroups)
        .values(groupIds.map((groupId) => ({ workflowId, groupId })))
        .onConflictDoNothing();
    }
  });
}

export async function setIntegrationGroups(
  integrationId: string,
  actingUserId: string,
  groupIds: string[]
) {
  const memberOf = await getUserGroupIds(actingUserId);
  await db.transaction(async (tx) => {
    if (memberOf.length > 0) {
      await tx
        .delete(integrationGroups)
        .where(
          and(
            eq(integrationGroups.integrationId, integrationId),
            inArray(integrationGroups.groupId, memberOf)
          )
        );
    }
    if (groupIds.length > 0) {
      await tx
        .insert(integrationGroups)
        .values(groupIds.map((groupId) => ({ integrationId, groupId })))
        .onConflictDoNothing();
    }
  });
}
