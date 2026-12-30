import { auth } from "@/lib/auth";

/** Tells AI apps how to sign in to the MCP server. They look for it here. */
export function GET(request: Request) {
  return auth.handler(request);
}
