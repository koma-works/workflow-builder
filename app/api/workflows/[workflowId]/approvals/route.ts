import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listOpenApprovals } from "@/lib/db/approvals";
import { getAccessibleWorkflow } from "@/lib/db/groups";

/** The approval gates that a workflow's runs are paused at */
export async function GET(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await getAccessibleWorkflow(workflowId, session.user.id))) {
      return NextResponse.json(
        { error: "Workflow not found" },
        { status: 404 }
      );
    }

    const includedId = new URL(request.url).searchParams.get("include");
    return NextResponse.json(await listOpenApprovals(workflowId, includedId));
  } catch (error) {
    console.error("Failed to get approvals:", error);
    return NextResponse.json(
      { error: "Failed to get approvals" },
      { status: 500 }
    );
  }
}
