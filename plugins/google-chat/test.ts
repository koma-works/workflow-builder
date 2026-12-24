/**
 * Checks the webhook URL's format only. Google has no read-only call for
 * webhooks, so a live check would post a message to the space.
 */
export async function testGoogleChat(credentials: Record<string, string>) {
  const webhookUrl = credentials.GOOGLE_CHAT_WEBHOOK_URL?.trim();

  if (!webhookUrl) {
    return { success: false, error: "GOOGLE_CHAT_WEBHOOK_URL is required" };
  }

  const url = URL.canParse(webhookUrl) ? new URL(webhookUrl) : null;
  if (
    url?.origin !== "https://chat.googleapis.com" ||
    !/^\/v1\/spaces\/[^/]+\/messages$/.test(url.pathname)
  ) {
    return {
      success: false,
      error:
        "Invalid webhook URL. It should look like https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=...",
    };
  }

  if (!(url.searchParams.get("key") && url.searchParams.get("token"))) {
    return {
      success: false,
      error:
        "The webhook URL is missing its key or token. Copy the full URL from Google Chat.",
    };
  }

  return { success: true };
}
