import "server-only";

import { and, desc, eq } from "drizzle-orm";
import type { ConnectedApp } from "../connected-apps-shared";
import { RUN_SCOPE } from "../mcp/config";
import { db } from "./index";
import {
  oauthAccessTokens,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
} from "./schema";

/** The AI apps that the person let connect to the MCP server */
export async function listConnectedApps(
  userId: string
): Promise<ConnectedApp[]> {
  const rows = await db
    .select({
      id: oauthConsents.clientId,
      name: oauthClients.name,
      scopes: oauthConsents.scopes,
      connectedAt: oauthConsents.updatedAt,
    })
    .from(oauthConsents)
    .innerJoin(oauthClients, eq(oauthClients.clientId, oauthConsents.clientId))
    .where(eq(oauthConsents.userId, userId))
    .orderBy(desc(oauthConsents.updatedAt));
  return rows.map(({ scopes, name, connectedAt, ...app }) => ({
    ...app,
    name: name || "Unnamed app",
    canRun: scopes.includes(RUN_SCOPE),
    connectedAt: connectedAt?.toISOString() ?? null,
  }));
}

/** Tokens work for up to an hour, so each request checks this too */
export async function isAppConnected(
  userId: string,
  clientId: string
): Promise<boolean> {
  const [row] = await db
    .select({ id: oauthConsents.id })
    .from(oauthConsents)
    .where(
      and(
        eq(oauthConsents.userId, userId),
        eq(oauthConsents.clientId, clientId)
      )
    )
    .limit(1);
  return Boolean(row);
}

/** Stops the app at once. It has to ask the person again. */
export async function disconnectApp(userId: string, clientId: string) {
  await db.transaction(async (tx) => {
    for (const table of [
      oauthConsents,
      oauthAccessTokens,
      oauthRefreshTokens,
    ]) {
      await tx
        .delete(table)
        .where(and(eq(table.userId, userId), eq(table.clientId, clientId)));
    }
  });
}
