import "server-only";

import { and, count, countDistinct, desc, eq, inArray, sql } from "drizzle-orm";
import { groupLogoUrl } from "../groups-shared";
import type { OverviewGroup, OverviewWorkflow } from "../overview-shared";
import { SINGLE_NODE_RUN_KEY } from "../single-node-run";
import { runStatus } from "./approvals";
import {
  editableWorkflowCondition,
  listGroupsForUser,
  resolveActiveGroupId,
  workflowListCondition,
} from "./groups";
import { db } from "./index";
import { workflowExecutions, workflowGroups, workflows } from "./schema";

const isActiveRun = inArray(workflowExecutions.status, ["pending", "running"]);

/** The groups of the user, with how many workflows and active runs each has */
async function getOverviewGroups(userId: string): Promise<OverviewGroup[]> {
  const groups = await listGroupsForUser(userId);
  if (groups.length === 0) {
    return [];
  }

  const counts = await db
    .select({
      groupId: workflowGroups.groupId,
      workflowCount: countDistinct(workflowGroups.workflowId),
      activeRunCount: count(workflowExecutions.id),
    })
    .from(workflowGroups)
    .leftJoin(
      workflowExecutions,
      and(
        eq(workflowExecutions.workflowId, workflowGroups.workflowId),
        isActiveRun
      )
    )
    .where(
      inArray(
        workflowGroups.groupId,
        groups.map((group) => group.id)
      )
    )
    .groupBy(workflowGroups.groupId);
  const countsByGroup = new Map(counts.map((row) => [row.groupId, row]));

  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    logoUrl: group.hasLogo ? groupLogoUrl(group.id, group.updatedAt) : null,
    memberCount: group.memberCount,
    workflowCount: countsByGroup.get(group.id)?.workflowCount ?? 0,
    activeRunCount: countsByGroup.get(group.id)?.activeRunCount ?? 0,
  }));
}

/**
 * The workflows in the user's list, each with the run that tells its status:
 * the newest run that waits for approval, otherwise the newest active run,
 * otherwise the newest finished one. Workflows with an
 * active run come first.
 */
async function getOverviewWorkflows(
  userId: string,
  activeGroupId: string | null
): Promise<OverviewWorkflow[]> {
  // Leaves out nodes and edges, which can be large
  const rows = await db
    .select({
      id: workflows.id,
      userId: workflows.userId,
      name: workflows.name,
      description: workflows.description,
      updatedAt: workflows.updatedAt,
      canEdit: sql<boolean>`${editableWorkflowCondition(userId)}`,
    })
    .from(workflows)
    .where(workflowListCondition(userId, activeGroupId))
    .orderBy(desc(workflows.updatedAt));
  if (rows.length === 0) {
    return [];
  }
  const workflowIds = rows.map((row) => row.id);

  const [runs, activeCounts, shared] = await Promise.all([
    db
      .selectDistinctOn([workflowExecutions.workflowId], {
        workflowId: workflowExecutions.workflowId,
        status: runStatus,
        startedAt: workflowExecutions.startedAt,
        completedAt: workflowExecutions.completedAt,
        stepName: sql<
          string | null
        >`${workflowExecutions.input} -> ${SINGLE_NODE_RUN_KEY}::text ->> 'nodeName'`,
      })
      .from(workflowExecutions)
      .where(inArray(workflowExecutions.workflowId, workflowIds))
      .orderBy(
        workflowExecutions.workflowId,
        desc(isActiveRun),
        desc(sql`${runStatus} = 'waiting'`),
        desc(workflowExecutions.startedAt)
      ),
    db
      .select({ workflowId: workflowExecutions.workflowId, value: count() })
      .from(workflowExecutions)
      .where(
        and(inArray(workflowExecutions.workflowId, workflowIds), isActiveRun)
      )
      .groupBy(workflowExecutions.workflowId),
    db
      .selectDistinct({ workflowId: workflowGroups.workflowId })
      .from(workflowGroups)
      .where(inArray(workflowGroups.workflowId, workflowIds)),
  ]);

  const runByWorkflow = new Map(runs.map((run) => [run.workflowId, run]));
  const activeByWorkflow = new Map(
    activeCounts.map((row) => [row.workflowId, row.value])
  );
  const sharedIds = new Set(shared.map((row) => row.workflowId));

  return rows
    .map((row) => {
      const run = runByWorkflow.get(row.id);
      return {
        id: row.id,
        name: row.name,
        description: row.description,
        updatedAt: row.updatedAt.toISOString(),
        isOwner: row.userId === userId,
        canEdit: row.canEdit,
        isShared: sharedIds.has(row.id),
        activeRunCount: activeByWorkflow.get(row.id) ?? 0,
        run: run
          ? {
              status: run.status,
              startedAt: run.startedAt.toISOString(),
              completedAt: run.completedAt?.toISOString() ?? null,
              stepName: run.stepName,
            }
          : null,
      };
    })
    .sort(
      (a, b) => Number(b.activeRunCount > 0) - Number(a.activeRunCount > 0)
    );
}

export async function getOverview(userId: string) {
  const activeGroupId = await resolveActiveGroupId(userId);
  const [overviewWorkflows, groups] = await Promise.all([
    getOverviewWorkflows(userId, activeGroupId),
    getOverviewGroups(userId),
  ]);
  return { activeGroupId, workflows: overviewWorkflows, groups };
}
