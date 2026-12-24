# Google Chat as workflow trigger

> How it would work: you write @Workflows PROJ-123 in a Chat space, the script calls your webhook with the key, and the ticket workflow starts.

**To set it up:**

Follow Google's Apps Script guide, using its section for Chat apps that aren't add-ons. You need a Business or Enterprise Google Workspace account.
In the script's project settings, add WEBHOOK_URL and API_KEY as script properties.

_Use this as the message handler, with your own repository URL:_
```
function onMessage(event) {
  const text = event.message.argumentText || event.message.text || "";
  const ticket = text.match(/[A-Z][A-Z0-9]+-\d+/);
  if (!ticket) return { text: "Send me a ticket ID, like PROJ-123." };

  const props = PropertiesService.getScriptProperties();
  const res = UrlFetchApp.fetch(props.getProperty("WEBHOOK_URL"), {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + props.getProperty("API_KEY") },
    payload: JSON.stringify({
      ticket_id: ticket[0],
      repository_url: "https://github.com/your-org/your-repo",
      base_branch: "main",
    }),
    muteHttpExceptions: true,
  });
  return { text: res.getResponseCode() === 200
    ? "Started work on " + ticket[0]
    : "Could not start: " + res.getContentText() };
}
```