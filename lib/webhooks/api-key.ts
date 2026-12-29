import "server-only";

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { getWorkflowAccess, getWorkflowGroupIds } from "@/lib/db/groups";
import { type ApiKey, apiKeys } from "@/lib/db/schema";
import { WebhookError } from "./webhook-error";

/** The API key in the Authorization header, with or without "Bearer" */
export async function findApiKey(request: Request): Promise<ApiKey> {
  const header = request.headers.get("Authorization");
  if (!header) {
    throw new WebhookError("Missing Authorization header", 401);
  }
  const key = header.startsWith("Bearer ") ? header.slice(7) : header;
  if (!key.startsWith("wfb_")) {
    throw new WebhookError("Invalid API key format", 401);
  }

  const keyHash = createHash("sha256").update(key).digest("hex");
  const apiKey = await db.query.apiKeys.findFirst({
    where: eq(apiKeys.keyHash, keyHash),
  });
  if (!apiKey) {
    throw new WebhookError("Invalid API key", 401);
  }

  // Update last used timestamp (don't await, fire and forget)
  db.update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, apiKey.id))
    .catch(() => {
      // Fire and forget - ignore errors
    });
  return apiKey;
}

/**
 * A personal key starts workflows that its owner created and may still run. A
 * group key starts any workflow shared with that group.
 */
export async function canStartWorkflow(
  apiKey: ApiKey,
  workflow: { id: string }
): Promise<boolean> {
  if (apiKey.groupId) {
    return (await getWorkflowGroupIds(workflow.id)).includes(apiKey.groupId);
  }
  const access = await getWorkflowAccess(workflow.id, apiKey.userId);
  return Boolean(access?.isOwner && access.canEdit);
}
