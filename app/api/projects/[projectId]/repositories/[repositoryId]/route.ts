import { requireProject, respond } from "@/lib/api/project-route-helpers";
import { unlinkRepository } from "@/lib/db/projects";
import { ProjectError } from "@/lib/projects/project-error";

/**
 * DELETE /api/projects/[projectId]/repositories/[repositoryId]?connection=
 * Remove the link. The repository itself is not changed.
 */
export function DELETE(
  request: Request,
  context: { params: Promise<{ projectId: string; repositoryId: string }> }
) {
  return respond(async () => {
    const { scope, project } = await requireProject(request, context);
    const { repositoryId } = await context.params;
    if (!(await unlinkRepository(scope, project, repositoryId))) {
      throw new ProjectError("Repository not found", 404);
    }
    return { success: true };
  });
}
