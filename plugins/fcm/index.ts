import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { FcmIcon } from "./icon";

const fcmPlugin: IntegrationPlugin = {
  type: "fcm",
  label: "Firebase (FCM)",
  description:
    "Send push notifications to Android, iOS and web apps with Firebase Cloud Messaging",

  icon: FcmIcon,

  formFields: [
    {
      id: "serviceAccountJson",
      label: "Service Account JSON",
      type: "password",
      placeholder: '{"type": "service_account", ...}',
      configKey: "serviceAccountJson",
      envVar: "FCM_SERVICE_ACCOUNT_JSON",
      helpText:
        "Paste the full key file from Project settings > Service accounts > Generate new private key in the ",
      helpLink: {
        text: "Firebase console",
        url: "https://console.firebase.google.com/project/_/settings/serviceaccounts/adminsdk",
      },
    },
    {
      id: "projectId",
      label: "Project ID",
      type: "text",
      placeholder: "my-firebase-project",
      configKey: "projectId",
      envVar: "FCM_PROJECT_ID",
      helpText:
        "Optional. Only needed to send through a different project than the one in the service account key.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testFcm } = await import("./test");
      return testFcm;
    },
  },

  actions: [
    {
      slug: "send-push-notification",
      label: "Send Push Notification",
      description: "Send a push notification to one or more devices",
      category: "Firebase (FCM)",
      stepFunction: "sendPushNotificationStep",
      stepImportPath: "send-push-notification",
      approval: {
        wording: {
          verb: "Send",
          doing: "Sending",
          done: "sent",
          one: "push notification",
          many: "push notifications",
        },
        consequence: "Push notifications can't be unsent",
        isFinal: true,
        targetFields: [],
        titleField: "title",
        editableFields: ["title", "body"],
      },
      outputFields: [
        { field: "successCount", description: "Number of devices accepted" },
        { field: "failureCount", description: "Number of devices that failed" },
        {
          field: "results",
          description: "Result per device with message ID or error",
        },
        {
          field: "unregisteredTokens",
          description: "Devices that are no longer registered, safe to delete",
        },
        { field: "dryRun", description: "Whether the send was validate only" },
      ],
      configFields: [
        {
          key: "deviceTokens",
          label: "Devices",
          type: "template-textarea",
          placeholder:
            "One or more device tokens, separated by commas or new lines, or {{NodeName.tokens}}",
          rows: 3,
          example: "{{NodeName.token}}",
          required: true,
        },
        {
          key: "identifierType",
          label: "Device Identifier",
          type: "select",
          options: [
            { value: "token", label: "Registration token" },
            { value: "fid", label: "Firebase installation ID (FID)" },
          ],
          defaultValue: "token",
        },
        {
          key: "title",
          label: "Title",
          type: "template-input",
          placeholder: "Order shipped or {{NodeName.title}}",
          example: "Order shipped",
          required: true,
        },
        {
          key: "body",
          label: "Body",
          type: "template-textarea",
          placeholder: "Your order {{NodeName.id}} is on its way",
          rows: 3,
          example: "Your order is on its way",
        },
        {
          type: "group",
          label: "Options",
          fields: [
            {
              key: "data",
              label: "Data (JSON)",
              type: "template-textarea",
              placeholder: '{"orderId": "{{NodeName.id}}"}',
              rows: 3,
              example: "",
            },
            {
              key: "imageUrl",
              label: "Image URL",
              type: "template-input",
              placeholder: "https://example.com/image.png",
              example: "",
            },
            {
              key: "webLink",
              label: "Web Click Link",
              type: "template-input",
              placeholder: "https://example.com/orders (web push only)",
              example: "",
            },
            {
              key: "priority",
              label: "Priority",
              type: "select",
              options: [
                { value: "high", label: "High" },
                { value: "normal", label: "Normal" },
              ],
              defaultValue: "high",
            },
            {
              key: "sound",
              label: "Sound",
              type: "select",
              options: [
                { value: "default", label: "Default" },
                { value: "none", label: "None" },
              ],
              defaultValue: "default",
            },
            {
              key: "ttlSeconds",
              label: "Time to Live (seconds)",
              type: "number",
              min: 0,
              placeholder: "Defaults to 4 weeks",
              example: "",
            },
            {
              key: "androidChannelId",
              label: "Android Channel ID",
              type: "template-input",
              placeholder: "Defaults to the channel in the app manifest",
              example: "",
            },
            {
              key: "dryRun",
              label: "Dry Run",
              type: "select",
              options: [
                { value: "false", label: "No, deliver the message" },
                { value: "true", label: "Yes, validate only" },
              ],
              defaultValue: "false",
            },
          ],
        },
      ],
    },
    {
      slug: "send-topic-notification",
      label: "Send Topic Notification",
      description:
        "Send a push notification to every device subscribed to a topic",
      category: "Firebase (FCM)",
      stepFunction: "sendTopicNotificationStep",
      stepImportPath: "send-topic-notification",
      approval: {
        wording: {
          verb: "Send",
          doing: "Sending",
          done: "sent",
          one: "topic notification",
          many: "topic notifications",
        },
        consequence: "Push notifications can't be unsent",
        isFinal: true,
        targetFields: ["topic", "condition"],
        titleField: "title",
        editableFields: ["title", "body"],
      },
      outputFields: [
        { field: "messageId", description: "FCM message ID" },
        { field: "target", description: "Topic or condition that was used" },
        { field: "dryRun", description: "Whether the send was validate only" },
      ],
      configFields: [
        {
          key: "topic",
          label: "Topic",
          type: "template-input",
          placeholder: "news or {{NodeName.topic}}",
          example: "news",
        },
        {
          key: "condition",
          label: "Topic Condition",
          type: "template-input",
          placeholder:
            "Instead of a topic: 'news' in topics && 'sports' in topics",
          example: "",
        },
        {
          key: "title",
          label: "Title",
          type: "template-input",
          placeholder: "Order shipped or {{NodeName.title}}",
          example: "Order shipped",
          required: true,
        },
        {
          key: "body",
          label: "Body",
          type: "template-textarea",
          placeholder: "Your order {{NodeName.id}} is on its way",
          rows: 3,
          example: "Your order is on its way",
        },
        {
          type: "group",
          label: "Options",
          fields: [
            {
              key: "data",
              label: "Data (JSON)",
              type: "template-textarea",
              placeholder: '{"orderId": "{{NodeName.id}}"}',
              rows: 3,
              example: "",
            },
            {
              key: "imageUrl",
              label: "Image URL",
              type: "template-input",
              placeholder: "https://example.com/image.png",
              example: "",
            },
            {
              key: "webLink",
              label: "Web Click Link",
              type: "template-input",
              placeholder: "https://example.com/orders (web push only)",
              example: "",
            },
            {
              key: "priority",
              label: "Priority",
              type: "select",
              options: [
                { value: "high", label: "High" },
                { value: "normal", label: "Normal" },
              ],
              defaultValue: "high",
            },
            {
              key: "sound",
              label: "Sound",
              type: "select",
              options: [
                { value: "default", label: "Default" },
                { value: "none", label: "None" },
              ],
              defaultValue: "default",
            },
            {
              key: "ttlSeconds",
              label: "Time to Live (seconds)",
              type: "number",
              min: 0,
              placeholder: "Defaults to 4 weeks",
              example: "",
            },
            {
              key: "androidChannelId",
              label: "Android Channel ID",
              type: "template-input",
              placeholder: "Defaults to the channel in the app manifest",
              example: "",
            },
            {
              key: "dryRun",
              label: "Dry Run",
              type: "select",
              options: [
                { value: "false", label: "No, deliver the message" },
                { value: "true", label: "Yes, validate only" },
              ],
              defaultValue: "false",
            },
          ],
        },
      ],
    },
  ],
};

registerIntegration(fcmPlugin);
export default fcmPlugin;
