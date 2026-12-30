import "server-only";

import { saveJiraTicket } from "@/lib/db/tickets";
import { readJiraTicket } from "@/lib/projects/jira";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";

type SaveJiraTicketResult =
  | {
      success: true;
      data: {
        key: string;
        summary: string;
        status?: string;
        projectKey: string;
        projectName: string;
        isNew: boolean;
        url: string;
      };
    }
  | { success: false; error: { message: string } };

export type SaveJiraTicketInput = StepInput & {
  issueKey: string;
  integrationId?: string;
};

/**
 * Reads the ticket from Jira and saves it in the app's own database, for
 * everyone who can use the connection. There is no stepHandler, because an exported project doesn't have that database.
 */
async function saveTicket({
  issueKey,
  integrationId,
}: SaveJiraTicketInput): Promise<SaveJiraTicketResult> {
  if (!integrationId) {
    return {
      success: false,
      error: { message: "Choose a Jira connection for this step" },
    };
  }
  try {
    const ticket = await readJiraTicket(integrationId, issueKey);
    const { isNew } = await saveJiraTicket(integrationId, ticket);
    return {
      success: true,
      data: {
        key: ticket.ticketKey,
        summary: ticket.summary,
        status: ticket.status ?? undefined,
        projectKey: ticket.projectKey,
        projectName: ticket.projectName,
        isNew,
        url: ticket.url,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: { message: `Failed to save ticket: ${getErrorMessage(error)}` },
    };
  }
}

export async function saveJiraTicketStep(
  input: SaveJiraTicketInput
): Promise<SaveJiraTicketResult> {
  "use step";

  return withStepLogging(input, () => saveTicket(input));
}

export const _integrationType = "jira";
