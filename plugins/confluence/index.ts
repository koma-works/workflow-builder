import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ConfluenceIcon } from "./icon";

const bodyFormatOptions = [
  { value: "text", label: "Plain text" },
  { value: "storage", label: "Storage format (XHTML)" },
  { value: "wiki", label: "Wiki markup" },
];

const confluencePlugin: IntegrationPlugin = {
  type: "confluence",
  label: "Confluence",
  description: "Search, read, create and update Confluence Cloud pages",

  icon: ConfluenceIcon,

  formFields: [
    {
      id: "siteUrl",
      label: "Confluence Site",
      type: "url",
      placeholder: "https://your-team.atlassian.net",
      configKey: "siteUrl",
      envVar: "CONFLUENCE_SITE_URL",
      helpText:
        "Your Atlassian site URL, or just the subdomain (your-team). /wiki is added automatically.",
    },
    {
      id: "email",
      label: "Atlassian Account Email",
      type: "text",
      placeholder: "you@example.com",
      configKey: "email",
      envVar: "CONFLUENCE_EMAIL",
      helpText: "The email of the Atlassian account that owns the API token.",
    },
    {
      id: "apiToken",
      label: "API Token",
      type: "password",
      placeholder: "ATATT...",
      configKey: "apiToken",
      envVar: "CONFLUENCE_API_TOKEN",
      helpText: "Create an API token at ",
      helpLink: {
        text: "id.atlassian.com/manage-profile/security/api-tokens",
        url: "https://id.atlassian.com/manage-profile/security/api-tokens",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testConfluence } = await import("./test");
      return testConfluence;
    },
  },

  actions: [
    {
      slug: "search-pages",
      label: "Search Pages",
      description: "Find Confluence pages by text, space or CQL",
      category: "Confluence",
      stepFunction: "searchPagesStep",
      stepImportPath: "search-pages",
      outputFields: [
        {
          field: "results",
          description:
            "Array of pages (id, title, spaceKey, version, updatedAt, url)",
        },
        { field: "count", description: "Number of results returned" },
      ],
      configFields: [
        {
          key: "text",
          label: "Text",
          type: "template-input",
          placeholder: "Words to search for",
          example: "release notes",
        },
        {
          key: "spaceKey",
          label: "Space Key",
          type: "template-input",
          placeholder: "ENG (optional)",
          example: "ENG",
        },
        {
          key: "limit",
          label: "Results to return",
          type: "number",
          min: 1,
          defaultValue: "25",
        },
        {
          type: "group",
          label: "Advanced",
          defaultExpanded: false,
          fields: [
            {
              key: "cql",
              label: "CQL Query",
              type: "template-textarea",
              placeholder:
                'Overrides Text and Space Key, e.g. type = page AND label = "runbook"',
              rows: 3,
            },
          ],
        },
      ],
    },
    {
      slug: "get-page",
      label: "Get Page",
      description: "Read a Confluence page and its content",
      category: "Confluence",
      stepFunction: "getPageStep",
      stepImportPath: "get-page",
      outputFields: [
        { field: "id", description: "Page ID" },
        { field: "title", description: "Page title" },
        { field: "text", description: "Page content as plain text" },
        { field: "body", description: "Page content in storage format" },
        { field: "version", description: "Current version number" },
        { field: "spaceId", description: "Space ID" },
        { field: "url", description: "URL to view the page" },
      ],
      configFields: [
        {
          key: "pageId",
          label: "Page ID",
          type: "template-input",
          placeholder: "123456789 or {{NodeName.id}}",
          example: "123456789",
          required: true,
        },
      ],
    },
    {
      slug: "create-page",
      label: "Create Page",
      description: "Create a new page in a Confluence space",
      category: "Confluence",
      stepFunction: "createPageStep",
      stepImportPath: "create-page",
      outputFields: [
        { field: "id", description: "Page ID" },
        { field: "title", description: "Page title" },
        { field: "url", description: "URL to view the page" },
      ],
      configFields: [
        {
          key: "spaceKey",
          label: "Space Key",
          type: "template-input",
          placeholder: "ENG",
          example: "ENG",
          required: true,
        },
        {
          key: "title",
          label: "Title",
          type: "template-input",
          placeholder: "Page title or {{NodeName.title}}",
          example: "Weekly report",
          required: true,
        },
        {
          key: "body",
          label: "Content",
          type: "template-textarea",
          placeholder: "Page content or {{NodeName.text}}",
          example: "Summary of this week's releases.",
          rows: 6,
        },
        {
          key: "bodyFormat",
          label: "Content Format",
          type: "select",
          defaultValue: "text",
          options: bodyFormatOptions,
        },
        {
          key: "parentId",
          label: "Parent Page ID",
          type: "template-input",
          placeholder: "Optional. Defaults to the space home page.",
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          defaultValue: "current",
          options: [
            { value: "current", label: "Published" },
            { value: "draft", label: "Draft" },
          ],
        },
      ],
    },
    {
      slug: "update-page",
      label: "Update Page",
      description: "Replace, append to or retitle a Confluence page",
      category: "Confluence",
      stepFunction: "updatePageStep",
      stepImportPath: "update-page",
      outputFields: [
        { field: "id", description: "Page ID" },
        { field: "title", description: "Page title" },
        { field: "version", description: "New version number" },
        { field: "url", description: "URL to view the page" },
      ],
      configFields: [
        {
          key: "pageId",
          label: "Page ID",
          type: "template-input",
          placeholder: "123456789 or {{NodeName.id}}",
          example: "123456789",
          required: true,
        },
        {
          key: "title",
          label: "Title",
          type: "template-input",
          placeholder: "Leave empty to keep the current title",
        },
        {
          key: "body",
          label: "Content",
          type: "template-textarea",
          placeholder: "Leave empty to keep the current content",
          rows: 6,
        },
        {
          key: "mode",
          label: "Update Mode",
          type: "select",
          defaultValue: "replace",
          options: [
            { value: "replace", label: "Replace content" },
            { value: "append", label: "Append to end" },
            { value: "prepend", label: "Insert at top" },
          ],
        },
        {
          key: "bodyFormat",
          label: "Content Format",
          type: "select",
          defaultValue: "text",
          options: bodyFormatOptions,
        },
        {
          key: "versionMessage",
          label: "Version Comment",
          type: "template-input",
          placeholder: "Optional note shown in page history",
        },
      ],
    },
    {
      slug: "add-page-comment",
      label: "Add Page Comment",
      description: "Add a footer comment to a Confluence page",
      category: "Confluence",
      stepFunction: "addPageCommentStep",
      stepImportPath: "add-page-comment",
      approval: {
        wording: {
          verb: "Add",
          doing: "Adding",
          done: "added",
          one: "Confluence comment",
          many: "Confluence comments",
        },
        consequence: "Comments can be deleted, but people are notified at once",
        isFinal: false,
        targetFields: ["pageId"],
        editableFields: ["body"],
      },
      outputFields: [
        { field: "id", description: "Comment ID" },
        { field: "pageId", description: "Page ID" },
        { field: "url", description: "URL to the comment" },
      ],
      configFields: [
        {
          key: "pageId",
          label: "Page ID",
          type: "template-input",
          placeholder: "123456789 or {{NodeName.id}}",
          example: "123456789",
          required: true,
        },
        {
          key: "body",
          label: "Comment",
          type: "template-textarea",
          placeholder: "Comment text or {{NodeName.text}}",
          example: "Reviewed and approved.",
          rows: 4,
          required: true,
        },
        {
          key: "bodyFormat",
          label: "Comment Format",
          type: "select",
          defaultValue: "text",
          options: [
            { value: "text", label: "Plain text" },
            { value: "storage", label: "Storage format (XHTML)" },
          ],
        },
      ],
    },
  ],
};

registerIntegration(confluencePlugin);
export default confluencePlugin;
