import { requireProjectScope, respond } from "@/lib/api/project-route-helpers";
import { disconnectApp, listConnectedApps } from "@/lib/db/connected-apps";
import { getMcpUrl } from "@/lib/mcp/config";
import { ProjectError } from "@/lib/projects/project-error";

/** GET /api/connected-apps : the AI apps the person let connect */
export function GET(request: Request) {
  return respond(async () => {
    const { userId } = await requireProjectScope(request);
    return { url: getMcpUrl(), apps: await listConnectedApps(userId) };
  });
}

/**
 * DELETE /api/connected-apps?id= : disconnects one. The ID is not in the path,
 * because it can be a web address.
 */
export function DELETE(request: Request) {
  return respond(async () => {
    const { userId } = await requireProjectScope(request);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      throw new ProjectError("App not found", 404);
    }
    await disconnectApp(userId, id);
    return { success: true };
  });
}
