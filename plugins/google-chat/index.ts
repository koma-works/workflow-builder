import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { GoogleChatIcon } from "./icon";

const googleChatPlugin: IntegrationPlugin = {
  type: "google-chat",
  label: "Google Chat",
  description: "Send messages to a Google Chat space",

  icon: GoogleChatIcon,

  formFields: [
    {
      id: "webhookUrl",
      label: "Webhook URL",
      // The URL contains a key and token, so treat it as a secret
      type: "password",
      placeholder: "https://chat.googleapis.com/v1/spaces/...",
      configKey: "webhookUrl",
      envVar: "GOOGLE_CHAT_WEBHOOK_URL",
      helpText:
        "In the space, open Apps & integrations and add a webhook. See ",
      helpLink: {
        text: "Google's webhook guide",
        url: "https://developers.google.com/chat/how-tos/webhooks",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testGoogleChat } = await import("./test");
      return testGoogleChat;
    },
  },

  actions: [
    {
      slug: "post-message",
      label: "Send Message",
      description: "Send a message to a Google Chat space",
      category: "Google Chat",
      stepFunction: "postMessageStep",
      stepImportPath: "post-message",
      approval: {
        wording: {
          verb: "Send",
          doing: "Sending",
          done: "sent",
          one: "Google Chat message",
          many: "Google Chat messages",
        },
        consequence: "Google Chat messages can't be unsent from here",
        isFinal: true,
        targetFields: [],
        editableFields: ["message"],
      },
      outputFields: [
        { field: "messageName", description: "Message resource name" },
        { field: "threadName", description: "Thread resource name" },
      ],
      configFields: [
        {
          key: "message",
          label: "Message",
          type: "template-textarea",
          placeholder:
            "Your message, in Markdown. Type @ to insert data from previous nodes.",
          rows: 4,
          example: "Hello from my workflow!",
          required: true,
        },
        {
          key: "threadKey",
          label: "Thread Key (optional)",
          type: "template-input",
          placeholder: "Messages with the same key share a thread",
          example: "PROJ-123",
        },
      ],
    },
  ],
};

// Auto-register on import
registerIntegration(googleChatPlugin);

export default googleChatPlugin;
