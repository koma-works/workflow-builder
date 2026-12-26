import { createWebhook, sleep } from "workflow";
import {
  type AgentOutcome,
  type AgentTask,
  abandonAgent,
  collectAgent,
  type PullRequestTarget,
  startAgent,
} from "./pull-request-agents";

/**
 * This file runs as part of the workflow, not as a step, because only a
 * workflow can pause on a webhook.
 */

type SuccessfulOutcome = Extract<AgentOutcome, { success: true }>;

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Starts an agent and pauses the workflow until it is done. The sandbox calls
 * the webhook when its script ends. A timer looks as well, because a crashed
 * sandbox never calls.
 */
export async function runAgent(
  target: PullRequestTarget,
  task: AgentTask
): Promise<SuccessfulOutcome> {
  const callback = createWebhook();
  try {
    // Registers the webhook before the sandbox can call it
    await callback.getConflict();
    const agent = await startAgent(target, task, callback.token);

    const deadline = Date.now() + (target.timeoutMinutes + 10) * 60_000;
    const called = callback.then(() => true);
    let wasCalled = false;
    let outcome: AgentOutcome | null = null;
    try {
      while (!outcome) {
        // The call comes only once, so after it only the timer is left
        wasCalled = wasCalled
          ? await sleep("1m").then(() => true)
          : await Promise.race([called, sleep("5m").then(() => false)]);
        outcome = await collectAgent(target, agent, Date.now() > deadline);
      }
    } catch (error) {
      await abandonAgent(target, agent, errorMessage(error));
      throw error;
    }

    if (!outcome.success) {
      throw new Error(`${task.name} failed: ${outcome.error}`);
    }
    return outcome;
  } finally {
    callback.dispose();
  }
}
