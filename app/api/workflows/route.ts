import { and, desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  accessibleWorkflowCondition,
  activeGroupWorkflowCondition,
  resolveActiveGroupId,
} from "@/lib/db/groups";
import { workflows } from "@/lib/db/schema";

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json([], { status: 200 });
    }

    // Scope the list to the group the user is working in, if any
    const activeGroupId = await resolveActiveGroupId(session.user.id);

    const userWorkflows = await db
      .select()
      .from(workflows)
      .where(
        activeGroupId
          ? and(
              accessibleWorkflowCondition(session.user.id),
              activeGroupWorkflowCondition(session.user.id, activeGroupId)
            )
          : accessibleWorkflowCondition(session.user.id)
      )
      .orderBy(desc(workflows.updatedAt));

    const mappedWorkflows = userWorkflows.map((workflow) => ({
      ...workflow,
      isOwner: workflow.userId === session.user.id,
      createdAt: workflow.createdAt.toISOString(),
      updatedAt: workflow.updatedAt.toISOString(),
    }));

    return NextResponse.json(mappedWorkflows);
  } catch (error) {
    console.error("Failed to get workflows:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to get workflows",
      },
      { status: 500 }
    );
  }
}
