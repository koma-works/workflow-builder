import {
  requireEditor,
  requireRepository,
  respond,
} from "@/lib/api/project-route-helpers";
import { deleteAddedFile, getAddedFile } from "@/lib/db/repository-files";
import { ProjectError } from "@/lib/projects/project-error";

type RouteContext = {
  params: Promise<{ projectId: string; repositoryId: string; fileId: string }>;
};

/** GET .../files/[fileId]?connection= : one file or skill with its contents */
export function GET(request: Request, context: RouteContext) {
  return respond(async () => {
    const { scope, repository } = await requireRepository(request, context);
    const { fileId } = await context.params;
    const file = await getAddedFile(scope, repository, fileId);
    if (!file) {
      throw new ProjectError("This was removed", 404);
    }
    return file;
  });
}

/** DELETE .../files/[fileId]?connection= */
export function DELETE(request: Request, context: RouteContext) {
  return respond(async () => {
    const { scope, repository } = await requireRepository(request, context);
    await requireEditor(
      scope,
      "Members can only view files and skills. Ask a group owner or admin to remove them."
    );
    const { fileId } = await context.params;
    if (!(await deleteAddedFile(scope, repository, fileId))) {
      throw new ProjectError("This was removed", 404);
    }
    return { success: true };
  });
}
