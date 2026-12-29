import "server-only";

import { saveJiraTicket } from "@/lib/db/tickets";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import { getJiraIssueStep } from "./get-jira-issue";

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
  const result = await getJiraIssueStep({ issueKey, integrationId, requiredLabels: null });
  if (!result.success) {
    return result;
  }

  const issue = result.data;
  const projectKey = issue.projectKey ?? issue.key.split("-")[0];
  const projectName = issue.projectName ?? projectKey;
  try {
    const { isNew } = await saveJiraTicket(integrationId, {
      jiraSite: new URL(issue.url).host.toLowerCase(),
      issueId: issue.id,
      ticketKey: issue.key,
      projectKey,
      projectName,
      summary: issue.summary,
      description: issue.description,
      status: issue.status ?? null,
      statusCategory: issue.statusCategory ?? null,
      issueType: issue.issueType ?? null,
      priority: issue.priority ?? null,
      assignee: issue.assignee ?? null,
      labels: issue.labels,
      url: issue.url,
      jiraUpdatedAt: issue.updated ? new Date(issue.updated) : new Date(),
    });
    return {
      success: true,
      data: {
        key: issue.key,
        summary: issue.summary,
        status: issue.status,
        projectKey,
        projectName,
        isNew,
        url: issue.url,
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
