import { parseDiagram } from "@komaworks/diagram-editor/format";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createDiagram, listDiagrams } from "@/lib/db/diagrams";
import { canCreateWorkflows } from "@/lib/db/groups";
import {
  DIAGRAM_READ_ONLY_MESSAGE,
  type SavedDiagrams,
} from "@/lib/diagrams-shared";

/** GET /api/diagrams: the diagrams of the active group, last changed first */
export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const [diagrams, canCreate] = await Promise.all([
      listDiagrams(session.user.id),
      canCreateWorkflows(session.user.id),
    ]);
    return NextResponse.json({ diagrams, canCreate } satisfies SavedDiagrams);
  } catch (error) {
    console.error("Failed to list diagrams:", error);
    return NextResponse.json(
      { error: "The diagrams couldn't be loaded" },
      { status: 500 }
    );
  }
}

/** POST /api/diagrams: adds a diagram to the active group */
export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    // Diagrams follow the rule for workflows: members can only look
    if (!(await canCreateWorkflows(session.user.id))) {
      return NextResponse.json(
        { error: DIAGRAM_READ_ONLY_MESSAGE },
        { status: 403 }
      );
    }
    const body = await request.json().catch(() => null);
    const result = parseDiagram(body?.diagram);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.errors.join(". ") },
        { status: 400 }
      );
    }
    return NextResponse.json(
      await createDiagram(session.user.id, result.diagram)
    );
  } catch (error) {
    console.error("Failed to create diagram:", error);
    return NextResponse.json(
      { error: "The diagram couldn't be created" },
      { status: 500 }
    );
  }
}
