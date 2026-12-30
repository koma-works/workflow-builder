import { parseDiagram } from "@komaworks/diagram-editor/format";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { deleteDiagram, getDiagram, updateDiagram } from "@/lib/db/diagrams";
import {
  DIAGRAM_READ_ONLY_MESSAGE,
  type SavedDiagram,
} from "@/lib/diagrams-shared";

type RouteContext = { params: Promise<{ diagramId: string }> };

type Access =
  | { ok: true; userId: string; saved: SavedDiagram }
  | { ok: false; response: NextResponse };

function fail(error: string, status: number) {
  return {
    ok: false,
    response: NextResponse.json({ error }, { status }),
  } as const;
}

async function requireDiagram(
  request: Request,
  context: RouteContext,
  { edit = false } = {}
): Promise<Access> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return fail("Unauthorized", 401);
  }
  const { diagramId } = await context.params;
  const saved = await getDiagram(diagramId, session.user.id);
  if (!saved) {
    return fail("Diagram not found", 404);
  }
  if (edit && !saved.canEdit) {
    return fail(DIAGRAM_READ_ONLY_MESSAGE, 403);
  }
  return { ok: true, userId: session.user.id, saved };
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const access = await requireDiagram(request, context);
    return access.ok ? NextResponse.json(access.saved) : access.response;
  } catch (error) {
    console.error("Failed to get diagram:", error);
    return fail("The diagram couldn't be loaded", 500).response;
  }
}

/** Saves the whole diagram. updatedAt is the version the change is based on. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const access = await requireDiagram(request, context, { edit: true });
    if (!access.ok) {
      return access.response;
    }
    const body = await request.json().catch(() => null);
    const result = parseDiagram(body?.diagram);
    if (!result.ok) {
      return fail(result.errors.join(". "), 400).response;
    }
    const knownUpdatedAt = new Date(body.updatedAt);
    if (Number.isNaN(knownUpdatedAt.getTime())) {
      return fail("updatedAt is required", 400).response;
    }
    const updatedAt = await updateDiagram(
      access.saved.id,
      access.userId,
      result.diagram,
      knownUpdatedAt
    );
    return updatedAt
      ? NextResponse.json({ updatedAt })
      : fail("Someone else changed this diagram", 409).response;
  } catch (error) {
    console.error("Failed to save diagram:", error);
    return fail("The diagram couldn't be saved", 500).response;
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const access = await requireDiagram(request, context, { edit: true });
    if (!access.ok) {
      return access.response;
    }
    await deleteDiagram(access.saved.id, access.userId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete diagram:", error);
    return fail("The diagram couldn't be deleted", 500).response;
  }
}
