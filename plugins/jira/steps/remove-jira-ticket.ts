import "server-only";

import { hideJiraTicket } from "@/lib/db/tickets";
import { findTicketId, getJiraSiteHost } from "@/lib/projects/jira";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";

type RemoveJiraTicketResult =
  | { success: true; data: { key: string; removed: boolean } }
  | { success: false; error: { message: string } };

export type RemoveJiraTicketInput = StepInput & {
  issueKey: string;
  integrationId?: string;
};

/**
 * Takes the ticket off the Tickets page for everyone who sees it through the
 * connection. Nothing changes in Jira. Like Save Ticket, there is no
 * stepHandler, because an exported project doesn't have the app's database.
 */
async function removeTicket({
  issueKey,
  integrationId,
}: RemoveJiraTicketInput): Promise<RemoveJiraTicketResult> {
  if (!integrationId) {
    return {
      success: false,
      error: { message: "Choose a Jira connection for this step" },
    };
  }
  const key = issueKey.trim().toUpperCase();
  try {
    // By Jira's own ID, because the key changes when a ticket moves
    const issueId = await findTicketId(integrationId, key);
    if (!issueId) {
      return {
        success: false,
        error: { message: `This Jira connection can't open ${key}` },
      };
    }
    const site = await getJiraSiteHost(integrationId);
    const removed = await hideJiraTicket({ site, issueId }, [integrationId]);
    return { success: true, data: { key, removed } };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to remove ticket: ${getErrorMessage(error)}` },
    };
  }
}

export async function removeJiraTicketStep(
  input: RemoveJiraTicketInput
): Promise<RemoveJiraTicketResult> {
  "use step";

  return withStepLogging(input, () => removeTicket(input));
}

export const _integrationType = "jira";
