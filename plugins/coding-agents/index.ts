import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ArchitectureResult } from "./components/architecture-result";
import { DocumentResult } from "./components/document-result";
import { CodingAgentsIcon } from "./icon";

const codingAgentsPlugin: IntegrationPlugin = {
  type: "coding-agents",
  label: "Coding Agents",
  description: "Explore code, review tickets and build pull requests",

  icon: CodingAgentsIcon,

  // The steps use the AI Gateway key, Vercel and Git fields of an AI Gateway
  // connection, so this plugin has no connections of its own
  connectionType: "ai-gateway",
  formFields: [],

  actions: [
    {
      slug: "explore-code",
      label: "Explore Code",
      description:
        "Read a repository and write a Markdown document about it: overview, features, architecture, structure, patterns and more",
      category: "Coding Agents",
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
            { value: "vercel/auto", label: "Vercel Auto" },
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
      slug: "save-knowledge",
      label: "Save Knowledge",
      description:
        "Save a document about a repository on a Vercel Drive. Review Ticket and the coding agents read it when they work on that repository",
      category: "Coding Agents",
      stepFunction: "saveKnowledgeStep",
      stepImportPath: "save-knowledge",
      outputFields: [
        { field: "repositoryUrl", description: "Repository URL" },
        { field: "drive", description: "Name of the Vercel Drive" },
        { field: "path", description: "Path of the file on the drive" },
      ],
      configFields: [
        {
          key: "repositoryUrl",
          label: "Repository URL",
          type: "template-input",
          placeholder: "{{ExploreCode.repositoryUrl}}",
          example: "https://github.com/owner/repo",
          required: true,
        },
        {
          key: "document",
          label: "Document",
          type: "template-textarea",
          placeholder:
            "{{ExploreCode.document}}. Replaces what was saved for this repository before",
          rows: 4,
          example: "{{ExploreCode.document}}",
          required: true,
        },
        {
          key: "baseBranch",
          label: "Base Branch",
          type: "template-input",
          placeholder: "{{ExploreCode.baseBranch}}",
          example: "{{ExploreCode.baseBranch}}",
        },
        {
          key: "commit",
          label: "Commit",
          type: "template-input",
          placeholder: "{{ExploreCode.commit}}",
          example: "{{ExploreCode.commit}}",
        },
      ],
    },
    {
      slug: "draw-architecture",
      label: "Draw Architecture",
      description:
        "Read a repository and draw its architecture as a diagram. Follow it with Save Diagram to edit it on the Diagrams page",
      category: "Coding Agents",
      stepFunction: "drawArchitectureStep",
      stepImportPath: "draw-architecture",
      outputFields: [
        { field: "diagram", description: "The diagram, for Save Diagram" },
        {
          field: "summary",
          description: "How the system is built, in two or three sentences",
        },
        { field: "repository", description: "Repository as owner/name" },
        { field: "repositoryUrl", description: "Repository URL" },
        { field: "baseBranch", description: "Branch that was read" },
        { field: "commit", description: "Commit that was read" },
        { field: "model", description: "Model that read the code" },
      ],
      outputConfig: { type: "component", component: ArchitectureResult },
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
          defaultValue: "vercel/auto",
          options: [
            { value: "vercel/auto", label: "Vercel Auto" },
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
              key: "diagramInstructions",
              label: "Extra Instructions",
              type: "template-textarea",
              placeholder:
                "For example: only the payment flow, or leave out the admin pages",
              rows: 3,
              example: "",
            },
            {
              key: "diagramTimeoutMinutes",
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
      category: "Coding Agents",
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
      category: "Coding Agents",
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
      category: "Coding Agents",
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
registerIntegration(codingAgentsPlugin);

export default codingAgentsPlugin;
