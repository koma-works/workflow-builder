/** Address and permissions of the MCP server, for AI apps such as Claude Code */
import { getBaseURL } from "@/lib/base-url";

const MCP_PATH = "/api/mcp";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/** What an app can ask for. The person can leave out starting workflows */
export const READ_SCOPE = "workflows:read";
export const RUN_SCOPE = "workflows:run";
/** Lets the app stay connected without signing in again every hour */
const OFFLINE_SCOPE = "offline_access";

export const MCP_SCOPES = [READ_SCOPE, RUN_SCOPE, OFFLINE_SCOPE];

/**
 * The address people give to their AI app, or null when this server can't
 * offer it: the sign-in for apps needs HTTPS, except on this computer.
 */
export function getMcpUrl(): string | null {
  const url = new URL(MCP_PATH, getBaseURL());
  return url.protocol === "https:" || LOCAL_HOSTS.includes(url.hostname)
    ? url.href
    : null;
}
