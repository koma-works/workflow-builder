import { requireRepository, respond } from "@/lib/api/project-route-helpers";
import { getRepositoryKnowledge } from "@/lib/projects/knowledge";

/**
 * GET /api/projects/[projectId]/repositories/[repositoryId]/knowledge?connection=
 * What was saved about a linked repository, or null. Only for repositories of
 * this project, because the drive can also hold those of other groups.
 */
export function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; repositoryId: string }> }
) {
  return respond(async () => {
    const { scope, repository } = await requireRepository(request, context);
    return getRepositoryKnowledge(scope, repository.url);
  });
}
