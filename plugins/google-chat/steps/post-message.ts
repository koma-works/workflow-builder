/**
 * STEP FUNCTION TEMPLATE
 *
 * This file contains the server-side execution logic for your action.
 *
 * Structure:
 * 1. `stepHandler` - Core logic that receives credentials as a parameter
 * 2. `postMessageStep` - Entry point that fetches credentials and wraps with logging
 *
 * TODO:
 * 1. Update the input/result types to match your action's fields
 * 2. Implement your API call logic in stepHandler
 * 3. The step function must be exported and match the name in index.ts
 */

import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessage } from "@/lib/utils";
import type { GoogleChatCredentials } from "../credentials";

// TODO: Customize result fields for your action
type PostMessageResult =
  | { success: true; resultId: string }
  | { success: false; error: string };

// Core input fields
export type PostMessageCoreInput = {
  spaceId: string;
  message: string;
  threadKey: string;
  userDisplayName: string;
  userImageUrl: string;
  userEmail: string;
  userRole: string;
};

// Full input includes integrationId and step context
export type PostMessageInput = StepInput &
  PostMessageCoreInput & {
    integrationId?: string;
  };

/**
 * Core logic
 */
async function stepHandler(
  input: PostMessageCoreInput,
  credentials: GoogleChatCredentials
): Promise<PostMessageResult> {


  try {
    // Your API call or business logic here
    // Example:
    // const client = new MyClient(apiKey);
    // const result = await client.doSomething(input.fieldA);


    return { success: true, resultId: "123" };
  } catch (error) {
    return {
      success: false,
      error: `Failed to execute action: ${getErrorMessage(error)}`,
    };
  }
}

/**
 * Step entry point
 */
export async function postMessageStep(
  input: PostMessageInput
): Promise<PostMessageResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}

export const _integrationType = "google-chat";
