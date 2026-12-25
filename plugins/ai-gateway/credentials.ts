export type AiGatewayCredentials = {
  AI_GATEWAY_API_KEY?: string;
  // Only used by the actions that start a Vercel Sandbox
  VERCEL_TOKEN?: string;
  VERCEL_TEAM_ID?: string;
  VERCEL_PROJECT_ID?: string;
  CODING_AGENT_GIT_TOKEN?: string;
};

// Labels of the connection's form fields, for error messages
const SANDBOX_FIELDS: [keyof AiGatewayCredentials, string][] = [
  ["AI_GATEWAY_API_KEY", "API Key"],
  ["VERCEL_TOKEN", "Vercel Access Token"],
  ["VERCEL_TEAM_ID", "Vercel Team ID"],
  ["VERCEL_PROJECT_ID", "Vercel Project ID"],
  ["CODING_AGENT_GIT_TOKEN", "Git Access Token"],
];

/**
 * Says which fields an action that starts a Vercel Sandbox misses, or returns
 * undefined when the connection has them all
 */
export function getMissingFieldsError(
  credentials: AiGatewayCredentials
): string | undefined {
  const missing = SANDBOX_FIELDS.filter(([key]) => !credentials[key]).map(
    ([, label]) => label
  );
  if (missing.length === 0) {
    return;
  }
  if (missing.length === SANDBOX_FIELDS.length) {
    return "This step has no AI Gateway connection with credentials. Choose one in the step's Connection field.";
  }
  return `The step's AI Gateway connection is missing: ${missing.join(", ")}. Edit the connection and fill in what is missing. Values in .env files are not used for this.`;
}
