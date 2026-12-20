/**
 * PLUGIN INDEX TEMPLATE
 *
 * This is the main plugin definition file. It registers your integration
 * and defines all actions, configuration fields, and metadata.
 *
 * Instructions:
 * 1. Replace all [PLACEHOLDERS] with your integration's values
 * 2. Run `pnpm discover-plugins` after creating your plugin
 */

import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { GoogleChatIcon } from "./icon";

const googleChatPlugin: IntegrationPlugin = {
  // Must be unique and match your folder name (e.g., "my-integration")
  type: "google-chat",

  // Display name shown in the UI
  label: "Google Chat",

  // Brief description of what this integration does
  description: "Send messages to Google Chat space",

  // Icon component - imported from ./icon.tsx
  // Can be a custom SVG component or use a Lucide icon directly
  icon: GoogleChatIcon,

  // Form fields for the integration settings dialog
  // These define what credentials/config users need to provide
  formFields: [
    
    {
      id: "spaceId",
      label: "Space ID",
      type: "text",
      placeholder: "Enter space ID",
      configKey: "spaceId",
      envVar: "GOOGLE_CHAT_SPACE_ID",
      helpText: "Enter the space ID for the Google Chat space",
      helpLink: {
        text: "Google Chat Space ID",
        url: "https://developers.google.com/chat/api/guides/spaces",
      },
    },
   
  ],

  // Test function for validating credentials
  // Lazy-loaded to avoid bundling server code in client
  testConfig: {
    getTestFunction: async () => {
      return async () => {
        return {
          success: true,
          message: "Test successful",
        };
      };
    },
  },

  // Actions provided by this integration
  actions: [
    {
      // Unique slug for this action (used in URLs and IDs)
      // Full action ID will be: "google-chat/[slug]"
      slug: "post-message",

      // Display name and description
      label: "Send Message",
      description: "Send message to Google Chat space",

      // Category for grouping in the action picker (usually integration name)
      category: "Google Chat",

      // Step function name and import path
      // The function must be exported from plugins/[integration]/steps/[stepImportPath].ts
      stepFunction: "postMessageStep",
      stepImportPath: "post-message",

      // Declarative config fields for the action
      // Supported types: "template-input", "template-textarea", "text", "number", "select", "schema-builder"
      configFields: [

     

        {
          key: "message",
          label: "Message",
          type: "template-textarea",
          placeholder: "Enter message",
          required: true,
        },
        {
          key: "threadKey",
          label: "Thread Key",
          type: "text",
          placeholder: "Enter thread key",
          required: true,
        },
        {
          key: "userDisplayName",
          label: "User Display Name",
          type: "text",
          placeholder: "Enter user display name",
          required: true,
        },
        {
          key: "userImageUrl",
          label: "User Image URL",
          type: "text",
          placeholder: "Enter user image URL",
          required: true,
        },
        {
          key: "userEmail",
          label: "User Email",
          type: "text",
          placeholder: "Enter user email",
          required: true,
        },
        {
          key: "userRole",
          label: "User Role",
          type: "text",
          placeholder: "Enter user role",
          required: true,
        },  
      ],
    },
    // Add more actions as needed 
],
};

// Auto-register on import
registerIntegration(googleChatPlugin);

export default googleChatPlugin;
