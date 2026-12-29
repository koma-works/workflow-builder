import { NextResponse } from "next/server";
import { resumeHook } from "workflow/api";
import { HookNotFoundError } from "workflow/errors";
import { denyRun } from "@/lib/api/group-route-helpers";
import {
  type ApprovalDecision,
  getApprovalToken,
  parseDecision,
} from "@/lib/approval-shared";
import { auth } from "@/lib/auth";
import {
  answerApproval,
  getApproval,
  reopenApproval,
} from "@/lib/db/approvals";
import { getWorkflowAccess } from "@/lib/db/groups";

async function resumeRun(approvalId: string, decision: ApprovalDecision) {
  const answer = () => resumeHook(getApprovalToken(approvalId), decision);
  try {
    await answer();
  } catch (error) {
    if (HookNotFoundError.is(error)) {
      throw error;
    }
    // The run only takes the first answer, so sending it twice does no harm
    await answer();
  }
}

/** Answers an approval gate, which lets the paused run go on */
export async function POST(
  request: Request,
  context: { params: Promise<{ approvalId: string }> }
) {
  try {
    const { approvalId } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const found = await getApproval(approvalId);
    if (!found) {
      return NextResponse.json(
        { error: "Approval not found" },
        { status: 404 }
      );
    }
    // Whoever may run the workflow may answer
    const access = await getWorkflowAccess(found.workflow.id, session.user.id);
    if (!access?.canEdit) {
      return denyRun(access);
    }

    const { approval } = found;
    const decision = parseDecision(
      approval.items,
      await request.json().catch(() => null)
    );
    if (typeof decision === "string") {
      return NextResponse.json({ error: decision }, { status: 400 });
    }

    const answeredBy = session.user.name || session.user.email;
    if (!(await answerApproval(approval, { ...decision, answeredBy }))) {
      return NextResponse.json(
        { error: "This was already answered" },
        { status: 409 }
      );
    }
    try {
      await resumeRun(approvalId, decision);
    } catch (error) {
      console.error("Failed to resume the run:", error);
      if (HookNotFoundError.is(error)) {
        await reopenApproval(approvalId);
        return NextResponse.json(
          { error: "This run is no longer waiting, so nothing was done" },
          { status: 409 }
        );
      }
      // The run may still have got the answer, so it must not be given again
      return NextResponse.json(
        { error: "Your answer is saved, but the run may not go on" },
        { status: 502 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to answer approval:", error);
    return NextResponse.json(
      { error: "Failed to save your answer" },
      { status: 500 }
    );
  }
}
