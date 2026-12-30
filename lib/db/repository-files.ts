import "server-only";

import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  ne,
  or,
  type SQL,
  sql,
  sum,
} from "drizzle-orm";
import type { NewAddedFile } from "../api/added-file-input";
import { ProjectError } from "../projects/project-error";
import type {
  AddedFile,
  AddedFileDetails,
  ProjectRepositoryInfo,
  RepositoryProvider,
} from "../projects-shared";
import { getWorkflowGroupIds } from "./groups";
import { db } from "./index";
import type { ProjectScope } from "./projects";
import {
  projectRepositories,
  type RepositoryFile,
  repositoryFiles,
  users,
  workflowExecutions,
  workflows,
} from "./schema";

const MAX_FILES = 50;
const MEGABYTE = 1024 * 1024;
const MAX_TOTAL_SIZE = 20 * MEGABYTE;

type Repository = Pick<ProjectRepositoryInfo, "provider" | "fullName">;

function repositoryCondition({ provider, fullName }: Repository) {
  return and(
    eq(repositoryFiles.provider, provider),
    eq(repositoryFiles.fullName, fullName.toLowerCase())
  );
}

/** SQL condition: it belongs to where the user is working now */
function scopeCondition({ userId, activeGroupId }: ProjectScope) {
  return activeGroupId
    ? eq(repositoryFiles.groupId, activeGroupId)
    : and(isNull(repositoryFiles.groupId), eq(repositoryFiles.userId, userId));
}

const listColumns = {
  id: repositoryFiles.id,
  kind: repositoryFiles.kind,
  name: repositoryFiles.name,
  description: repositoryFiles.description,
  size: repositoryFiles.size,
  addedBy: users.name,
  updatedAt: repositoryFiles.updatedAt,
};

export async function listAddedFiles(
  scope: ProjectScope,
  repository: Repository
): Promise<AddedFile[]> {
  const rows = await db
    .select(listColumns)
    .from(repositoryFiles)
    .leftJoin(users, eq(users.id, repositoryFiles.userId))
    .where(and(scopeCondition(scope), repositoryCondition(repository)))
    .orderBy(desc(repositoryFiles.kind), asc(repositoryFiles.name));
  return rows.map((row) => ({
    ...row,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function getAddedFile(
  scope: ProjectScope,
  repository: Repository,
  id: string
): Promise<AddedFileDetails | undefined> {
  const [row] = await db
    .select({ ...listColumns, contents: repositoryFiles.contents })
    .from(repositoryFiles)
    .leftJoin(users, eq(users.id, repositoryFiles.userId))
    .where(
      and(
        eq(repositoryFiles.id, id),
        scopeCondition(scope),
        repositoryCondition(repository)
      )
    );
  return row && { ...row, updatedAt: row.updatedAt.toISOString() };
}

/** Adds the file or skill, and replaces the one with the same name */
export async function saveAddedFile(
  scope: ProjectScope,
  repository: Repository,
  file: NewAddedFile
): Promise<AddedFile> {
  const { userId, activeGroupId } = scope;
  const [others] = await db
    .select({ count: count(), size: sum(repositoryFiles.size) })
    .from(repositoryFiles)
    .where(
      and(
        scopeCondition(scope),
        repositoryCondition(repository),
        or(
          ne(repositoryFiles.kind, file.kind),
          ne(repositoryFiles.name, file.name)
        )
      )
    );
  if (
    others.count >= MAX_FILES ||
    Number(others.size) + file.size > MAX_TOTAL_SIZE
  ) {
    throw new ProjectError(
      `A repository can have up to ${MAX_FILES} files and skills, and ${MAX_TOTAL_SIZE / MEGABYTE} MB in total. Remove some first.`,
      400
    );
  }

  const [{ id }] = await db
    .insert(repositoryFiles)
    .values({
      ...file,
      provider: repository.provider,
      fullName: repository.fullName.toLowerCase(),
      userId,
      groupId: activeGroupId,
    })
    .onConflictDoUpdate({
      target: [
        activeGroupId ? repositoryFiles.groupId : repositoryFiles.userId,
        repositoryFiles.provider,
        repositoryFiles.fullName,
        repositoryFiles.kind,
        repositoryFiles.name,
      ],
      targetWhere: activeGroupId
        ? sql`${repositoryFiles.groupId} is not null`
        : sql`${repositoryFiles.groupId} is null`,
      set: {
        description: file.description,
        size: file.size,
        contents: file.contents,
        userId,
        updatedAt: new Date(),
      },
    })
    .returning({ id: repositoryFiles.id });
  const saved = await getAddedFile(scope, repository, id);
  if (!saved) {
    throw new ProjectError("This was removed", 404);
  }
  const { contents, ...listed } = saved;
  return listed;
}

export async function deleteAddedFile(
  scope: ProjectScope,
  repository: Repository,
  id: string
): Promise<boolean> {
  const deleted = await db
    .delete(repositoryFiles)
    .where(
      and(
        eq(repositoryFiles.id, id),
        scopeCondition(scope),
        repositoryCondition(repository)
      )
    )
    .returning({ id: repositoryFiles.id });
  return deleted.length > 0;
}

/** SQL condition: the repository is linked to a project of the same group */
function isLinkedCondition(): SQL {
  return exists(
    db
      .select({ id: projectRepositories.id })
      .from(projectRepositories)
      .where(
        and(
          eq(projectRepositories.provider, repositoryFiles.provider),
          eq(
            sql`lower(${projectRepositories.fullName})`,
            repositoryFiles.fullName
          ),
          or(
            eq(projectRepositories.groupId, repositoryFiles.groupId),
            and(
              isNull(projectRepositories.groupId),
              isNull(repositoryFiles.groupId),
              eq(projectRepositories.userId, repositoryFiles.userId)
            )
          )
        )
      )
  );
}

/**
 * What the agents of a run get: files and skills of the groups the workflow is
 * in, or its creator's own when it is in none. Not those of a repository that
 * is no longer linked, because nobody can see them. When two groups have one
 * with the same name, the newest is used.
 */
export async function listFilesForRun(
  executionId: string,
  repository: { provider: RepositoryProvider; fullName: string }
): Promise<Pick<RepositoryFile, "kind" | "name" | "contents">[]> {
  const [workflow] = await db
    .select({ id: workflows.id, userId: workflows.userId })
    .from(workflowExecutions)
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .where(eq(workflowExecutions.id, executionId));
  if (!workflow) {
    return [];
  }
  const groupIds = await getWorkflowGroupIds(workflow.id);
  return await db
    .selectDistinctOn([repositoryFiles.kind, repositoryFiles.name], {
      kind: repositoryFiles.kind,
      name: repositoryFiles.name,
      contents: repositoryFiles.contents,
    })
    .from(repositoryFiles)
    .where(
      and(
        repositoryCondition(repository),
        groupIds.length > 0
          ? inArray(repositoryFiles.groupId, groupIds)
          : and(
              isNull(repositoryFiles.groupId),
              eq(repositoryFiles.userId, workflow.userId)
            ),
        isLinkedCondition()
      )
    )
    .orderBy(
      repositoryFiles.kind,
      repositoryFiles.name,
      desc(repositoryFiles.updatedAt)
    );
}
