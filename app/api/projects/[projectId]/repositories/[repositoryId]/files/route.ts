import { readAddedFile } from "@/lib/api/added-file-input";
import {
  requireEditor,
  requireRepository,
  respond,
} from "@/lib/api/project-route-helpers";
import { listAddedFiles, saveAddedFile } from "@/lib/db/repository-files";

type RouteContext = {
  params: Promise<{ projectId: string; repositoryId: string }>;
};

/**
 * GET /api/projects/[projectId]/repositories/[repositoryId]/files?connection=
 * Files and skills that the group added for the agents of this repository
 */
export function GET(request: Request, context: RouteContext) {
  return respond(async () => {
    const { scope, repository } = await requireRepository(request, context);
    return listAddedFiles(scope, repository);
  });
}

/**
 * POST /api/projects/[projectId]/repositories/[repositoryId]/files?connection=
 * Add one, or replace the one with that name: { kind, contents }. Not for
 * members, because it steers agents that run code and push it.
 */
export function POST(request: Request, context: RouteContext) {
  return respond(async () => {
    const { scope, repository } = await requireRepository(request, context);
    await requireEditor(
      scope,
      "Members can only view files and skills. Ask a group owner or admin to add them."
    );
    return saveAddedFile(scope, repository, await readAddedFile(request));
  });
}
