import "server-only";

import { findTicketId } from "./jira";

/** What a connection gets from Jira: "unknown" when Jira gave no answer */
export type Access =
  | { state: "open"; issueId: string }
  | { state: "closed" | "unknown" };

/** Whether the connection can open the ticket, by its key or Jira's own ID */
export async function checkAccess(
  connectionId: string,
  ticketKey: string
): Promise<Access> {
  try {
    const issueId = await findTicketId(connectionId, ticketKey);
    return issueId ? { state: "open", issueId } : { state: "closed" };
  } catch (error) {
    console.error("[Jira] Could not check a connection:", error);
    return { state: "unknown" };
  }
}
