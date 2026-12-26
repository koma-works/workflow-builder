/** Steps that open and close an approval gate. The workflow waits in between. */
import "server-only";

import { inArray } from "drizzle-orm";
import { getApprovalItem } from "../action-approval";
import { db } from "../db";
import { completeApproval, createApproval } from "../db/approvals";
import { integrations } from "../db/schema";

export type ApprovalStepInput = {
  id: string;
  name: string;
  /** Settings of the step with its references filled in */
  config: Record<string, unknown>;
};

export async function openApprovalStep(input: {
  approvalId: string;
  executionId: string;
  steps: ApprovalStepInput[];
}): Promise<void> {
  "use step";

  const { approvalId, executionId, steps } = input;
  const connectionIds = steps
    .map(({ config }) => config.integrationId)
    .filter((id): id is string => typeof id === "string" && id !== "");
  const connections =
    connectionIds.length > 0
      ? await db
          .select({ id: integrations.id, name: integrations.name })
          .from(integrations)
          .where(inArray(integrations.id, connectionIds))
      : [];

  await createApproval({
    id: approvalId,
    executionId,
    items: steps.map((step) =>
      getApprovalItem({
        ...step,
        connectionName: connections.find(
          ({ id }) => id === step.config.integrationId
        )?.name,
      })
    ),
  });
}

export async function closeApprovalStep(input: {
  approvalId: string;
  failedIds: string[];
}): Promise<void> {
  "use step";

  await completeApproval(input.approvalId, input.failedIds);
}
