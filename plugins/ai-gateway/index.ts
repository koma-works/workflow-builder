import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { DocumentResult } from "./components/document-result";
import { AiGatewayIcon } from "./icon";

const aiGatewayPlugin: IntegrationPlugin = {
  type: "ai-gateway",
  label: "AI Gateway",
  description: "Generate text and images, explore code, review tickets and run coding agents",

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
      placeholder: "Only for the code, ticket and pull request actions",
      configKey: "vercelToken",
      envVar: "VERCEL_TOKEN",
      helpText:
        "Only needed for the code, ticket and pull request actions, which start a Vercel Sandbox. Create one at ",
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
        "Only needed for the code, ticket and pull request actions. Found in team settings.",
    },
    {
      id: "vercelProjectId",
      label: "Vercel Project ID",
      type: "text",
      placeholder: "prj_...",
      configKey: "projectId",
      envVar: "VERCEL_PROJECT_ID",
      helpText:
        "Only needed for the code, ticket and pull request actions. The project that sandboxes are created in.",
    },
    {
      id: "gitToken",
      label: "Git Access Token",
      type: "password",
      placeholder: "GitHub or Bitbucket token",
      configKey: "gitToken",
      envVar: "CODING_AGENT_GIT_TOKEN",
      helpText:
        "Only needed for the code, ticket and pull request actions. A token from the site that hosts the repository, and that can read it. For Bitbucket, use an access token or an Atlassian API token created with scopes. All but Explore Code and Review Ticket also need to write to it and its pull requests.",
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
      slug: "explore-code",
      label: "Explore Code",
      description:
        "Read a repository and write a Markdown document about it: overview, features, architecture, structure, patterns and more",
      category: "AI Gateway",
      stepFunction: "exploreCodeStep",
      stepImportPath: "explore-code",
      outputFields: [
        { field: "document", description: "The whole document, as Markdown" },
        {
          field: "summary",
          description: "What the project is, in two or three sentences",
        },
        { field: "repository", description: "Repository as owner/name" },
        { field: "branch", description: "Branch that was read" },
        { field: "repositoryUrl", description: "Repository URL" },
        { field: "baseBranch", description: "Same as branch" },
        { field: "commit", description: "Commit that was read" },
        { field: "model", description: "Model that wrote the document" },
      ],
      outputConfig: { type: "component", component: DocumentResult },
      configFields: [
        {
          key: "repositoryUrl",
          label: "Repository URL",
          type: "template-input",
          placeholder: "https://github.com/owner/repo (or bitbucket.org)",
          example: "https://github.com/owner/repo",
          required: true,
        },
        {
          key: "baseBranch",
          label: "Base Branch",
          type: "template-input",
          placeholder: "Leave empty for the default branch",
          example: "",
        },
        {
          key: "agentModel",
          label: "Model",
          type: "select",
          defaultValue: "anthropic/claude-sonnet-5.6",
          options: [
            { value: "anthropic/claude-opus-5.6", label: "Claude Opus 5.6" },
            { value: "anthropic/claude-fable-5.2", label: "Claude Fable 5.2" },
            { value: "anthropic/claude-sonnet-5.6", label: "Claude Sonnet 5.6" },
            { value: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5" },
          ],
        },
        {
          type: "group",
          label: "Options",
          fields: [
            {
              key: "exploreInstructions",
              label: "Extra Instructions",
              type: "template-textarea",
              placeholder:
                "For example: focus on the payment flow, or write in Estonian",
              rows: 3,
              example: "",
            },
            {
              key: "exploreTimeoutMinutes",
              label: "Time Limit (minutes)",
              type: "number",
              min: 5,
              placeholder: "20 (up to 40 on Vercel Hobby)",
              example: "",
            },
          ],
        },
      ],
    },
    {
      slug: "review-ticket",
      label: "Review Ticket",
      description:
        "Read the repository and its docs, then return a plan for the ticket or the business questions that block it",
      category: "AI Gateway",
      stepFunction: "reviewTicketStep",
      stepImportPath: "review-ticket",
      outputFields: [
        {
          field: "ready",
          description: "True when there are no questions left to answer",
        },
        {
          field: "plan",
          description:
            "Checklist of changes, with assumptions and code to follow, as Markdown",
        },
        {
          field: "questions",
          description:
            "Business questions with options to tick, as Markdown. Empty when ready",
        },
        { field: "model", description: "Model that reviewed the ticket" },
      ],
      configFields: [
        {
          key: "ticketTitle",
          label: "Ticket Title",
          type: "template-input",
          placeholder: "{{GetIssue.key}} {{GetIssue.summary}}",
          example: "{{GetIssue.key}} {{GetIssue.summary}}",
        },
        {
          key: "ticketDescription",
          label: "Ticket Description",
          type: "template-textarea",
          placeholder:
            "Describe the work, or use {{GetIssue.description}} from an earlier step",
          rows: 6,
          example: "{{GetIssue.description}}",
        },
        {
          key: "ticketComments",
          label: "Ticket Comments",
          type: "template-textarea",
          placeholder:
            "{{GetIssue.comments}}, so answered questions are not asked again",
          rows: 2,
          example: "{{GetIssue.comments}}",
        },
        {
          key: "repositoryUrl",
          label: "Repository URL",
          type: "template-input",
          placeholder: "https://github.com/owner/repo (or bitbucket.org)",
          example: "https://github.com/owner/repo",
          required: true,
        },
        {
          key: "baseBranch",
          label: "Base Branch",
          type: "template-input",
          placeholder: "main",
          defaultValue: "main",
        },
        {
          key: "docsPath",
          label: "Docs Folder",
          type: "template-input",
          placeholder: "docs",
          defaultValue: "docs",
        },
        {
          key: "agentModel",
          label: "Model",
          type: "select",
          defaultValue: "anthropic/claude-sonnet-5.6",
          options: [
            { value: "anthropic/claude-opus-5.6", label: "Claude Opus 5.6" },
            { value: "anthropic/claude-fable-5.2", label: "Claude Fable 5.2" },
            { value: "anthropic/claude-sonnet-5.6", label: "Claude Sonnet 5.6" },
            { value: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5" },
          ],
        },
        {
          type: "group",
          label: "Options",
          fields: [
            {
              key: "reviewInstructions",
              label: "Extra Instructions",
              type: "template-textarea",
              placeholder:
                "For example: always ask which customer group a change is for",
              rows: 3,
              example: "",
            },
            {
              key: "reviewTimeoutMinutes",
              label: "Time Limit (minutes)",
              type: "number",
              min: 1,
              placeholder: "4 (up to 12 on Vercel Pro)",
              example: "",
            },
          ],
        },
      ],
    },
    {
      slug: "run-coding-agent",
      label: "Run Coding Agent",
      description:
        "Start Claude Code in a Vercel Sandbox to implement a ticket and open a pull request",
      category: "AI Gateway",
      stepFunction: "runCodingAgentStep",
      stepImportPath: "run-coding-agent",
      outputFields: [
        { field: "branch", description: "Branch the agent will push" },
        {
          field: "branchUrl",
          description: "Link to the branch, live once the agent has pushed",
        },
        { field: "baseBranch", description: "Branch the work starts from" },
        { field: "model", description: "Model the agent uses" },
        { field: "sandboxName", description: "Name of the Vercel Sandbox" },
        { field: "sessionId", description: "Vercel Sandbox session ID" },
        { field: "commandId", description: "ID of the agent command" },
      ],
      configFields: [
        {
          key: "ticketTitle",
          label: "Ticket Title",
          type: "template-input",
          placeholder: "{{GetIssue.key}} {{GetIssue.summary}}",
          example: "{{GetIssue.key}} {{GetIssue.summary}}",
        },
        {
          key: "ticketDescription",
          label: "Ticket Description",
          type: "template-textarea",
          placeholder:
            "Describe the work, or use {{GetIssue.description}} from an earlier step",
          rows: 6,
          example: "{{GetIssue.description}}",
          required: true,
        },
        {
          key: "repositoryUrl",
          label: "Repository URL",
          type: "template-input",
          placeholder: "https://github.com/owner/repo (or bitbucket.org)",
          example: "https://github.com/owner/repo",
          required: true,
        },
        {
          key: "baseBranch",
          label: "Base Branch",
          type: "template-input",
          placeholder: "main",
          defaultValue: "main",
        },
        {
          key: "agentModel",
          label: "Model",
          type: "select",
          defaultValue: "anthropic/claude-opus-5.6",
          options: [
            { value: "anthropic/claude-opus-5.6", label: "Claude Opus 5.6" },
            { value: "anthropic/claude-fable-5.2", label: "Claude Fable 5.2" },
            { value: "anthropic/claude-sonnet-5.6", label: "Claude Sonnet 5.6" },
            { value: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5" },
          ],
        },
        {
          type: "group",
          label: "Options",
          fields: [
            {
              key: "agentInstructions",
              label: "Extra Instructions",
              type: "template-textarea",
              placeholder: "For example: add tests, do not change the API",
              rows: 3,
              example: "",
            },
            {
              key: "timeoutMinutes",
              label: "Time Limit (minutes)",
              type: "number",
              min: 5,
              placeholder: "30 (Vercel Hobby allows up to 45)",
              example: "",
            },
          ],
        },
      ],
    },
    {
      slug: "build-and-test-pull-request",
      label: "Build and Test Pull Request",
      description:
        "Have a coding agent open a pull request, then test it and send problems back to the coding agent until it passes",
      category: "AI Gateway",
      stepFunction: "buildAndTestPullRequestStep",
      stepImportPath: "build-and-test-pull-request",
      outputFields: [
        {
          field: "passed",
          description:
            "True when the last testing round found no problems. False when problems are left for a person",
        },
        { field: "pullRequestUrl", description: "Link to the pull request" },
        { field: "pullRequestNumber", description: "Pull request number" },
        { field: "branch", description: "Branch of the pull request" },
        { field: "rounds", description: "Number of testing rounds that ran" },
        { field: "summary", description: "Summary of the last testing round" },
        {
          field: "problems",
          description: "Problems that are left, as Markdown. Empty when passed",
        },
      ],
      configFields: [
        {
          key: "ticketTitle",
          label: "Ticket Title",
          type: "template-input",
          placeholder: "{{GetIssue.key}} {{GetIssue.summary}}",
          example: "{{GetIssue.key}} {{GetIssue.summary}}",
        },
        {
          key: "ticketDescription",
          label: "Ticket Description",
          type: "template-textarea",
          placeholder:
            "Describe the work, or use {{GetIssue.description}} from an earlier step",
          rows: 6,
          example: "{{GetIssue.description}}",
          required: true,
        },
        {
          key: "repositoryUrl",
          label: "Repository URL",
          type: "template-input",
          placeholder: "https://github.com/owner/repo (or bitbucket.org)",
          example: "https://github.com/owner/repo",
          required: true,
        },
        {
          key: "baseBranch",
          label: "Base Branch",
          type: "template-input",
          placeholder: "main",
          defaultValue: "main",
        },
        {
          key: "agentModel",
          label: "Coding Model",
          type: "select",
          defaultValue: "anthropic/claude-opus-5.6",
          options: [
            { value: "anthropic/claude-opus-5.6", label: "Claude Opus 5.6" },
            { value: "anthropic/claude-fable-5.2", label: "Claude Fable 5.2" },
            { value: "anthropic/claude-sonnet-5.6", label: "Claude Sonnet 5.6" },
            { value: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5" },
          ],
        },
        {
          key: "testModel",
          label: "Testing Model",
          type: "select",
          defaultValue: "anthropic/claude-sonnet-5.6",
          options: [
            { value: "anthropic/claude-opus-5.6", label: "Claude Opus 5.6" },
            { value: "anthropic/claude-fable-5.2", label: "Claude Fable 5.2" },
            { value: "anthropic/claude-sonnet-5.6", label: "Claude Sonnet 5.6" },
            { value: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5" },
          ],
        },
        {
          key: "maxTestRounds",
          label: "Testing Rounds (at most)",
          type: "number",
          min: 1,
          defaultValue: "3",
          placeholder: "3 (up to 10)",
          example: "3",
        },
        {
          type: "group",
          label: "Options",
          fields: [
            {
              key: "agentInstructions",
              label: "Coding Instructions",
              type: "template-textarea",
              placeholder: "For example: add tests, do not change the API",
              rows: 3,
              example: "",
            },
            {
              key: "testInstructions",
              label: "Testing Instructions",
              type: "template-textarea",
              placeholder:
                "For example: run pnpm test, then start the app and try the new page",
              rows: 3,
              example: "",
            },
            {
              key: "timeoutMinutes",
              label: "Time Limit per Agent (minutes)",
              type: "number",
              min: 5,
              placeholder: "30 (up to 40 on Vercel Hobby)",
              example: "",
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
