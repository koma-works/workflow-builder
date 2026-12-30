import "server-only";

import {
  type DiagramData,
  parseDiagram,
} from "@komaworks/diagram-editor/format";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import type { DiagramSummary, SavedDiagram } from "../diagrams-shared";
import {
  accessibleDiagramCondition,
  editableDiagramCondition,
  getWorkflowGroupIds,
  resolveActiveGroupId,
} from "./groups";
import { db } from "./index";
import { diagrams, workflowExecutions, workflows } from "./schema";

/** Diagrams of the group the user is working in, and those in no group */
export async function listDiagrams(userId: string): Promise<DiagramSummary[]> {
  const groupId = await resolveActiveGroupId(userId);
  const rows = await db
    .select({
      id: diagrams.id,
      title: sql<string>`${diagrams.data}->>'title'`,
      boxCount: sql<number>`jsonb_array_length(${diagrams.data}->'nodes')`,
      updatedAt: diagrams.updatedAt,
    })
    .from(diagrams)
    .where(
      and(
        accessibleDiagramCondition(userId),
        groupId
          ? or(eq(diagrams.groupId, groupId), isNull(diagrams.groupId))
          : undefined
      )
    )
    .orderBy(desc(diagrams.updatedAt));
  return rows.map((row) => ({
    ...row,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function getDiagram(
  id: string,
  userId: string
): Promise<SavedDiagram | null> {
  const [row] = await db
    .select({
      id: diagrams.id,
      diagram: diagrams.data,
      updatedAt: diagrams.updatedAt,
      canEdit: sql<boolean>`${editableDiagramCondition(userId)}`,
    })
    .from(diagrams)
    .where(and(eq(diagrams.id, id), accessibleDiagramCondition(userId)))
    .limit(1);
  if (!row) {
    return null;
  }
  // The database doesn't keep the order of the fields, reading them again does
  const result = parseDiagram(row.diagram);
  return {
    ...row,
    diagram: result.ok ? result.diagram : row.diagram,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function insertDiagram(
  userId: string,
  groupId: string | null,
  data: DiagramData
): Promise<{ id: string }> {
  const now = new Date();
  const [row] = await db
    .insert(diagrams)
    .values({
      userId,
      groupId,
      data,
      // The database clock is more precise than what the browser sends back
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: diagrams.id });
  return row;
}

/** Adds a diagram to the group the user is working in */
export async function createDiagram(
  userId: string,
  data: DiagramData
): Promise<{ id: string }> {
  return await insertDiagram(userId, await resolveActiveGroupId(userId), data);
}

/**
 * Adds a diagram for a run of a workflow, to a group the workflow is in. With
 * several, the one that the person who started it is working in comes first.
 * Never replaces a diagram, because people edit them.
 */
export async function createDiagramFromRun(
  executionId: string,
  data: DiagramData
): Promise<{ id: string }> {
  const [run] = await db
    .select({ workflowId: workflows.id, userId: workflowExecutions.userId })
    .from(workflowExecutions)
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .where(eq(workflowExecutions.id, executionId));
  if (!run) {
    throw new Error("The run of this step was not found");
  }
  const groupIds = await getWorkflowGroupIds(run.workflowId);
  const activeGroupId = await resolveActiveGroupId(run.userId);
  const groupId =
    groupIds.find((id) => id === activeGroupId) ?? groupIds.sort()[0] ?? null;
  return await insertDiagram(run.userId, groupId, data);
}

/**
 * Saves a diagram, unless it was saved by someone else after `knownUpdatedAt`.
 * Returns when it was saved, or null.
 */
export async function updateDiagram(
  id: string,
  userId: string,
  data: DiagramData,
  knownUpdatedAt: Date
): Promise<string | null> {
  // Two saves within a millisecond must not look like the same version
  const updatedAt = new Date(
    Math.max(Date.now(), knownUpdatedAt.getTime() + 1)
  );
  const rows = await db
    .update(diagrams)
    .set({ data, updatedAt })
    .where(
      and(
        eq(diagrams.id, id),
        eq(diagrams.updatedAt, knownUpdatedAt),
        editableDiagramCondition(userId)
      )
    )
    .returning({ id: diagrams.id });
  return rows.length > 0 ? updatedAt.toISOString() : null;
}

export async function deleteDiagram(id: string, userId: string) {
  await db
    .delete(diagrams)
    .where(and(eq(diagrams.id, id), editableDiagramCondition(userId)));
}
