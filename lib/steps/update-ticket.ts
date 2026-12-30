/**
 * Executable step function for the Update Ticket action
 */
import "server-only";

import { updateTicketFromRun } from "../db/custom-projects";
import { isCustomTicketStatus } from "../projects-shared";
import { getErrorMessage } from "../utils";
import { type StepInput, withStepLogging } from "./step-handler";

type UpdateTicketResult =
  | { success: true; data: { key: string; status: string; url: string } }
  | { success: false; error: { message: string } };

export type UpdateTicketInput = StepInput & {
  /** The ticket_url or ticket_id of a custom ticket */
  ticketReference?: string;
  /** Empty keeps the status */
  ticketStatus?: string;
  ticketComment?: string;
};

async function updateTicket({
  ticketReference,
  ticketStatus,
  ticketComment,
  _context,
}: UpdateTicketInput): Promise<UpdateTicketResult> {
  const fail = (message: string) => ({
    success: false as const,
    error: { message },
  });
  const reference = ticketReference?.trim();
  const status = ticketStatus || undefined;
  const comment = ticketComment?.trim();
  if (!reference) {
    return fail("Choose the ticket to update, such as the trigger's ticket_url");
  }
  if (!_context?.executionId) {
    return fail("This step only works in a run of a saved workflow");
  }
  if (status !== undefined && !isCustomTicketStatus(status)) {
    return fail(`"${status}" is not a status. Use To Do, In Progress or Done.`);
  }
  if (!(status || comment)) {
    return fail("Choose a new status or write a comment");
  }
  try {
    return {
      success: true,
      data: await updateTicketFromRun(_context.executionId, reference, {
        status,
        comment,
      }),
    };
  } catch (error) {
    return fail(getErrorMessage(error));
  }
}

// biome-ignore lint/suspicious/useAwait: workflow "use step" requires async
export async function updateTicketStep(
  input: UpdateTicketInput
): Promise<UpdateTicketResult> {
  "use step";
  return withStepLogging(input, () => updateTicket(input));
}
updateTicketStep.maxRetries = 0;
