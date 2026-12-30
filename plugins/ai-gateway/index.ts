import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ChangelogResult, CommitReportResult } from "./components/changelog-result";
import { AiGatewayIcon } from "./icon";

const aiGatewayPlugin: IntegrationPlugin = {
  type: "ai-gateway",
  label: "AI Gateway",
  description: "Generate text, images, changelogs and reports with AI models",

  icon: AiGatewayIcon,

  formFields: [
    {
      id: "openaiApiKey",
      label: "API Key",
      type: "password",
      placeholder: "Your AI Gateway API key",
      configKey: "apiKey",
      envVar: "AI_GATEWAY_API_KEY",
      helpText: "Get your API key from ",
      helpLink: {
        text: "vercel.com/ai-gateway",
        url: "https://vercel.com/docs/ai-gateway/getting-started",
      },
    },
    {
      id: "vercelToken",
      label: "Vercel Access Token",
      type: "password",
      placeholder: "Only for the Coding Agents actions",
      configKey: "vercelToken",
      envVar: "VERCEL_TOKEN",
      helpText:
        "Only needed for the Coding Agents actions, which start a Vercel Sandbox. Create one at ",
      helpLink: {
        text: "vercel.com/account/tokens",
        url: "https://vercel.com/account/tokens",
      },
    },
    {
      id: "vercelTeamId",
      label: "Vercel Team ID",
      type: "text",
      placeholder: "team_...",
      configKey: "teamId",
      envVar: "VERCEL_TEAM_ID",
      helpText:
        "Only needed for the Coding Agents actions. Found in team settings.",
    },
    {
      id: "vercelProjectId",
      label: "Vercel Project ID",
      type: "text",
      placeholder: "prj_...",
      configKey: "projectId",
      envVar: "VERCEL_PROJECT_ID",
      helpText:
        "Only needed for the Coding Agents actions. The project that sandboxes are created in.",
    },
    {
      id: "gitToken",
      label: "Git Access Token",
      type: "password",
      placeholder: "GitHub or Bitbucket token",
      configKey: "gitToken",
      envVar: "CODING_AGENT_GIT_TOKEN",
      helpText:
        "Only needed for the Coding Agents actions. A token from the site that hosts the repository, and that can read it. For Bitbucket, use an access token or an Atlassian API token created with scopes. All but Explore Code and Review Ticket also need to write to it and its pull requests.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testAiGateway } = await import("./test");
      return testAiGateway;
    },
  },

  dependencies: {
    ai: "^7.1.18",
    openai: "^7.82.1",
    "@google/genai": "^1.28.0",
    zod: "^4.6.7",
  },

  actions: [
    {
      slug: "generate-text",
      label: "Generate Text",
      description: "Generate text using AI models",
      category: "AI Gateway",
      stepFunction: "generateTextStep",
      stepImportPath: "generate-text",
      configFields: [
        {
          key: "aiFormat",
          label: "Output Format",
          type: "select",
          defaultValue: "text",
          options: [
            { value: "text", label: "Text" },
            { value: "object", label: "Object" },
          ],
        },
        {
          key: "aiModel",
          label: "Model",
          type: "select",
          defaultValue: "meta/llama-4-scout",
          options: [
            // Current models
            { value: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet 4.5" },
            { value: "anthropic/claude-haiku-4.5", label: "Claude Haiku 4.5" },
            { value: "anthropic/claude-opus-4.5", label: "Claude Opus 4.5" },
            { value: "meta/llama-4-scout", label: "Llama 4 Scout" },
            { value: "meta/llama-4-maverick", label: "Llama 4 Maverick" },
            { value: "openai/gpt-5.2", label: "GPT-5.2" },
            { value: "openai/gpt-5.2-pro", label: "GPT-5.2 Pro" },
            {
              value: "google/gemini-3-pro-preview",
              label: "Gemini 3 Pro Preview",
            },
            { value: "google/gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite" },
            { value: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash" },
            { value: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro" },
            // Legacy models (kept for backwards compatibility)
            { value: "anthropic/claude-sonnet-4.0", label: "Claude Sonnet 4.0" },
            {
              value: "anthropic/claude-3.5-sonnet-20241022",
              label: "Claude 3.5 Sonnet",
            },
            { value: "anthropic/claude-3-7-sonnet", label: "Claude 3.7 Sonnet" },
            { value: "openai/gpt-4o", label: "GPT-4o" },
            { value: "openai/gpt-4o-mini", label: "GPT-4o Mini" },
            { value: "openai/o1", label: "o1" },
            { value: "openai/o1-mini", label: "o1 Mini" },
            { value: "openai/gpt-4-turbo", label: "GPT-4 Turbo" },
            { value: "openai/gpt-3.5-turbo", label: "GPT-3.5 Turbo" },
            { value: "google/gemini-4.0-flash", label: "Gemini 4.0 Flash" },
            { value: "google/gemini-2.0-flash", label: "Gemini 2.0 Flash" },
            {
              value: "google/gemini-2.0-flash-lite",
              label: "Gemini 2.0 Flash Lite",
            },
            { value: "meta/llama-4-instruct", label: "Llama 4 Instruct" },
          ],
        },
        {
          key: "aiPrompt",
          label: "Prompt",
          type: "template-textarea",
          placeholder:
            "Enter your prompt here. Use {{NodeName.field}} to reference previous outputs.",
          rows: 4,
          example: "Summarize the following text: {{Scrape.markdown}}",
          required: true,
        },
        {
          key: "aiSchema",
          label: "Schema",
          type: "schema-builder",
          showWhen: { field: "aiFormat", equals: "object" },
        },
      ],
    },
    {
      slug: "generate-image",
      label: "Generate Image",
      description: "Generate images using AI models",
      category: "AI Gateway",
      stepFunction: "generateImageStep",
      stepImportPath: "generate-image",
      outputFields: [{ field: "base64", description: "Base64-encoded image data" }],
      outputConfig: { type: "image", field: "base64" },
      configFields: [
        {
          key: "imageModel",
          label: "Model",
          type: "select",
          defaultValue: "google/imagen-4.0-generate-001",
          options: [
            {
              value: "google/imagen-4.0-generate-001",
              label: "Imagen 4",
            },
            {
              value: "google/imagen-4.0-fast-generate-001",
              label: "Imagen 4 Fast",
            },
            {
              value: "google/imagen-4.0-ultra-generate-001",
              label: "Imagen 4 Ultra",
            },
            {
              value: "bfl/flux-kontext-pro",
              label: "FLUX.1 Kontext Pro",
            },
            {
              value: "bfl/flux-kontext-max",
              label: "FLUX.1 Kontext Max",
            },
          ],
        },
        {
          key: "imagePrompt",
          label: "Prompt",
          type: "template-textarea",
          placeholder:
            "Describe the image you want to generate. Use {{NodeName.field}} to reference previous outputs.",
          rows: 4,
          example: "A serene mountain landscape at sunset",
          required: true,
        },
      ],
    },
    {
      slug: "write-changelog",
      label: "Write Changelog",
      description:
        "Write a Markdown changelog from finished tickets, merged pull requests and commits. Matches them by ticket key, so each change is listed once",
      category: "AI Gateway",
      stepFunction: "writeChangelogStep",
      stepImportPath: "write-changelog",
      outputFields: [
        { field: "document", description: "The changelog, as Markdown" },
        { field: "version", description: "Version from the settings" },
        { field: "changeCount", description: "Number of changes that were read" },
        { field: "entryCount", description: "Number of entries in the changelog" },
        {
          field: "leftOut",
          description: "Changes that no entry is about (title, url)",
        },
        {
          field: "warnings",
          description: "What could not be read, from the Gaps setting",
        },
        { field: "model", description: "Model that wrote the changelog" },
      ],
      outputConfig: { type: "component", component: ChangelogResult },
      configFields: [
        {
          key: "tickets",
          label: "Tickets",
          type: "template-input",
          placeholder: "The issues of a Search Issues step",
          example: "{{SearchIssues.issues}}",
        },
        {
          key: "pullRequests",
          label: "Pull Requests",
          type: "template-input",
          placeholder: "The pullRequests of a List Pull Requests step",
          example: "{{ListPullRequests.pullRequests}}",
        },
        {
          key: "commits",
          label: "Commits",
          type: "template-input",
          placeholder: "The commits of a List Commits step",
          example: "{{ListCommits.commits}}",
        },
        {
          key: "version",
          label: "Version",
          type: "template-input",
          placeholder: "Optional, shown in the heading",
          example: "1.4.0",
        },
        {
          key: "since",
          label: "From",
          type: "template-input",
          placeholder: "Only for the heading. The lists decide what is included",
          example: "2026-01-01",
        },
        {
          key: "until",
          label: "To",
          type: "template-input",
          placeholder: "Only for the heading",
          example: "2026-01-31",
        },
        {
          key: "audience",
          label: "Written for",
          type: "select",
          defaultValue: "users",
          options: [
            { value: "users", label: "People who use the software" },
            { value: "developers", label: "Developers" },
          ],
        },
        {
          key: "changelogModel",
          label: "Model",
          type: "select",
          defaultValue: "anthropic/claude-sonnet-5.6",
          options: [
            { value: "anthropic/claude-opus-5.6", label: "Claude Opus 5.6" },
            { value: "anthropic/claude-sonnet-5.6", label: "Claude Sonnet 5.6" },
            { value: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5" },
          ],
        },
        {
          type: "group",
          label: "Options",
          fields: [
            {
              key: "changelogLinks",
              label: "Links to tickets, pull requests and commits",
              type: "select",
              defaultValue: "yes",
              options: [
                { value: "yes", label: "After each entry" },
                { value: "no", label: "None" },
              ],
            },
            {
              key: "changelogLanguage",
              label: "Language",
              type: "template-input",
              placeholder: "English",
              example: "English",
            },
            {
              key: "changelogInstructions",
              label: "Extra Instructions",
              type: "template-textarea",
              placeholder: "Such as: leave out changes to the admin area",
              rows: 3,
            },
            {
              key: "gaps",
              label: "Gaps",
              type: "template-textarea",
              placeholder:
                "failedRepositories and limitedRepositories of the steps before, one per line. Shown as warnings, not in the changelog",
              rows: 3,
            },
          ],
        },
      ],
    },
    {
      slug: "write-commit-report",
      label: "Write Commit Report",
      description:
        "Write a readable Markdown report of the work in a list of commits, grouped by repository. Send its document with a later step, such as Google Chat",
      category: "AI Gateway",
      stepFunction: "writeCommitReportStep",
      stepImportPath: "write-commit-report",
      outputFields: [
        { field: "document", description: "The report, as Markdown" },
        { field: "period", description: "First and last commit date, in UTC" },
        { field: "commitCount", description: "Number of commits that were read" },
        { field: "repositoryCount", description: "Number of repositories" },
        {
          field: "leftOut",
          description: "Commits that the report doesn't mention (title, url)",
        },
        {
          field: "warnings",
          description: "Repositories that could not be read completely",
        },
        { field: "model", description: "Model that wrote the report" },
      ],
      outputConfig: { type: "component", component: CommitReportResult },
      configFields: [
        {
          key: "commits",
          label: "Commits",
          type: "template-input",
          placeholder: "The whole output of a List Commits step",
          example: "{{ListCommits}}",
          required: true,
        },
        {
          key: "reportTitle",
          label: "Title",
          type: "template-input",
          placeholder: "Commit report, with the dates of the commits",
          example: "Work done this week",
        },
        {
          key: "reportAudience",
          label: "Written for",
          type: "select",
          defaultValue: "everyone",
          options: [
            { value: "everyone", label: "Everyone, in plain words" },
            { value: "developers", label: "Developers" },
          ],
        },
        {
          key: "reportLength",
          label: "Length",
          type: "select",
          defaultValue: "short",
          options: [
            { value: "short", label: "Short, for a chat message" },
            { value: "detailed", label: "Detailed" },
          ],
        },
        {
          key: "reportModel",
          label: "Model",
          type: "select",
          defaultValue: "anthropic/claude-sonnet-5.6",
          options: [
            { value: "anthropic/claude-opus-5.6", label: "Claude Opus 5.6" },
            { value: "anthropic/claude-sonnet-5.6", label: "Claude Sonnet 5.6" },
            { value: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5" },
          ],
        },
        {
          type: "group",
          label: "Options",
          fields: [
            {
              key: "reportLinks",
              label: "Links to commits",
              type: "select",
              defaultValue: "yes",
              options: [
                { value: "yes", label: "After each entry" },
                { value: "no", label: "None" },
              ],
            },
            {
              key: "reportAuthors",
              label: "Authors",
              type: "select",
              defaultValue: "no",
              options: [
                { value: "no", label: "Not shown" },
                { value: "yes", label: "Below each repository" },
              ],
            },
            {
              key: "reportLanguage",
              label: "Language",
              type: "template-input",
              placeholder: "English. The headings are always in English",
              example: "English",
            },
            {
              key: "reportInstructions",
              label: "Extra Instructions",
              type: "template-textarea",
              placeholder: "Such as: leave out test changes",
              rows: 3,
            },
          ],
        },
      ],
    },
  ],
};

// Auto-register on import
registerIntegration(aiGatewayPlugin);

export default aiGatewayPlugin;
