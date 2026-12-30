import "server-only";

import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { RUN_SCOPE } from "./config";

export type ConnectRequest = {
  /** Sent back with the answer. It is signed, so it can't be changed */
  query: string;
  clientName: string;
  /** Host that vouches for the app, when it has one */
  clientHost: string | null;
  /** Where the answer goes */
  returnsTo: string;
  scopes: string[];
  asksToRun: boolean;
};

function getHost(url: string): string {
  const { host } = new URL(url);
  // Apps on a computer can have an address of their own, such as cursor://
  return host && url.startsWith("http") ? host : url;
}

/** Keeps what was signed. A page can have other parameters of its own */
function getSignedQuery(search: URLSearchParams): string {
  const signed = new Set(["sig", "ba_param", ...search.getAll("ba_param")]);
  return new URLSearchParams(
    [...search].filter(([name]) => signed.has(name))
  ).toString();
}

/**
 * What an app asks for on the consent page. Null when the request is not from
 * our own sign-in, is too old, or the app is unknown.
 */
export async function readConnectRequest(
  search: URLSearchParams
): Promise<ConnectRequest | null> {
  const query = getSignedQuery(search);
  const { secret } = await auth.$context;
  if (!(await verifyOAuthQueryParams(query, secret))) {
    return null;
  }
  const params = new URLSearchParams(query);
  const clientId = params.get("client_id") ?? "";
  const client = await auth.api
    .getOAuthClientPublic({
      query: { client_id: clientId },
      headers: await headers(),
    })
    .catch(() => null);
  if (!client) {
    return null;
  }
  const scopes = (params.get("scope") ?? "").split(" ").filter(Boolean);
  return {
    query,
    clientName: client.client_name || "An app without a name",
    clientHost: clientId.startsWith("https://") ? getHost(clientId) : null,
    returnsTo: getHost(params.get("redirect_uri") ?? ""),
    scopes,
    asksToRun: scopes.includes(RUN_SCOPE),
  };
}
