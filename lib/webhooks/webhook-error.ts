/** An error whose message and status are sent to the caller of a webhook */
export class WebhookError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "WebhookError";
    this.status = status;
  }
}
