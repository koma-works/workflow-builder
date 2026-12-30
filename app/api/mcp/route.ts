import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { auth } from "@/lib/auth";
import { isAppConnected } from "@/lib/db/connected-apps";
import { resolveActiveGroupId } from "@/lib/db/groups";
import { getMcpUrl, MCP_SCOPES, READ_SCOPE, RUN_SCOPE } from "@/lib/mcp/config";
import { createMcpServer, type McpCaller } from "@/lib/mcp/server";

// Reading a ticket asks Jira and the Vercel Drive
export const maxDuration = 60;

const mcpUrl = getMcpUrl();

function fail(message: string, status: number, headers?: HeadersInit) {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32_000, message }, id: null },
    { status, headers }
  );
}

/** Makes the app ask the person again */
function failDisconnected(url: string) {
  const metadata = new URL(url);
  metadata.pathname = `/.well-known/oauth-protected-resource${metadata.pathname}`;
  return fail("This app was disconnected", 401, {
    "WWW-Authenticate": `Bearer error="invalid_token", resource_metadata="${metadata}"`,
  });
}

async function serve(request: Request, caller: McpCaller): Promise<Response> {
  // Each request stands alone, so any instance of the app can answer it
  return await createMcpHandler(() => createMcpServer(caller)).fetch(request);
}

/**
 * POST /api/mcp
 * The MCP server, for AI apps such as Claude Code and Cursor. An app acts as
 * the person who connected it, with their role in the group they work in.
 */
export const POST = mcpUrl
  ? requireMcpAuth(
      auth,
      async (request, { sub, azp, scope }) => {
        if (
          !(sub && typeof azp === "string" && (await isAppConnected(sub, azp)))
        ) {
          return failDisconnected(mcpUrl);
        }
        return await serve(request, {
          scope: {
            userId: sub,
            activeGroupId: await resolveActiveGroupId(sub),
          },
          canRun: String(scope).split(" ").includes(RUN_SCOPE),
        });
      },
      {
        resource: mcpUrl,
        requiredScopes: [READ_SCOPE],
        challengeScopes: MCP_SCOPES,
      }
    )
  : () => fail("The MCP server needs an address with HTTPS", 404);
