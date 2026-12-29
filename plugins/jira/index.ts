import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { JiraIcon } from "./icon";

const jiraPlugin: IntegrationPlugin = {
  type: "jira",
  label: "Jira",
  description:
    "Create, search, update, comment on and transition Jira Cloud issues",

  icon: JiraIcon,

  formFields: [
    {
      id: "siteUrl",
      label: "Jira Site",
      type: "url",
      placeholder: "https://your-team.atlassian.net",
      configKey: "siteUrl",
      envVar: "JIRA_SITE_URL",
      helpText: "Your Jira Cloud site URL, or just the subdomain (your-team).",
    },
    {
      id: "email",
      label: "Atlassian Account Email",
      type: "text",
      placeholder: "you@example.com",
      configKey: "email",
      envVar: "JIRA_EMAIL",
      helpText: "The email of the Atlassian account that owns the API token.",
    },
    {
      id: "apiToken",
      label: "API Token",
      type: "password",
      placeholder: "ATATT...",
      configKey: "apiToken",
      envVar: "JIRA_API_TOKEN",
      helpText: "Create an API token at ",
      helpLink: {
        text: "id.atlassian.com/manage-profile/security/api-tokens",
        url: "https://id.atlassian.com/manage-profile/security/api-tokens",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testJira } = await import("./test");
      return testJira;
    },
  },

  actions: [
    {
      slug: "create-jira-issue",
      label: "Create Issue",
      description: "Create a new issue in a Jira project",
      category: "Jira",
      stepFunction: "createJiraIssueStep",
      stepImportPath: "create-jira-issue",
      outputFields: [
        { field: "id", description: "Issue ID" },
        { field: "key", description: "Issue key (e.g. PROJ-123)" },
        { field: "url", description: "URL to view the issue" },
      ],
      configFields: [
        {
          key: "projectKey",
          label: "Project Key",
          type: "template-input",
          placeholder: "PROJ",
          example: "PROJ",
          required: true,
        },
        {
          key: "issueType",
          label: "Issue Type",
          type: "template-input",
          placeholder: "Task, Bug, Story, Epic, Subtask",
          example: "Task",
          defaultValue: "Task",
        },
        {
          key: "summary",
          label: "Summary",
          type: "template-input",
          placeholder: "Issue title or {{NodeName.title}}",
          example: "Fix login redirect",
          required: true,
        },
        {
          key: "description",
          label: "Description",
          type: "template-textarea",
          placeholder: "Plain text. Blank lines start new paragraphs.",
          example: "Users are sent to the home page after signing in.",
          rows: 5,
        },
        {
          type: "group",
          label: "More Fields",
          defaultExpanded: false,
          fields: [
            {
              key: "priority",
              label: "Priority",
              type: "template-input",
              placeholder: "Highest, High, Medium, Low, Lowest",
              example: "High",
            },
            {
              key: "assigneeAccountId",
              label: "Assignee Account ID",
              type: "template-input",
              placeholder: "Atlassian account ID",
            },
            {
              key: "labels",
              label: "Labels",
              type: "template-input",
              placeholder: "Comma separated: backend, urgent",
            },
            {
              key: "parentKey",
              label: "Parent Issue Key",
              type: "template-input",
              placeholder: "PROJ-100 (epic or parent for subtasks)",
            },
          ],
        },
      ],
    },
    {
      slug: "get-jira-issue",
      label: "Get Issue",
      description: "Get the details of a Jira issue",
      category: "Jira",
      stepFunction: "getJiraIssueStep",
      stepImportPath: "get-jira-issue",
      outputFields: [
        { field: "key", description: "Issue key" },
        { field: "summary", description: "Issue summary" },
        { field: "description", description: "Description as plain text" },
        { field: "status", description: "Current status" },
        { field: "issueType", description: "Issue type" },
        { field: "priority", description: "Priority" },
        { field: "assignee", description: "Assignee display name" },
        { field: "reporter", description: "Reporter display name" },
        { field: "projectKey", description: "Project key" },
        { field: "projectName", description: "Project name" },
        { field: "labels", description: "Array of labels" },
        { field: "comments", description: "Comments as returned by Jira" },
        { field: "url", description: "URL to view the issue" },
        { field: "hasLabels", description: "True when all required labels are present" },
      ],
      configFields: [
        {
          key: "issueKey",
          label: "Issue Key",
          type: "template-input",
          placeholder: "PROJ-123 or {{NodeName.key}}",
          example: "PROJ-123",
          required: true,
        },
        {
          key: "requiredLabels",
          label: "Required Labels",
          type: "template-input",
          placeholder: "Comma separated: backend, urgent",
          example: "backend, urgent",
        },
      ],
    },
    {
      slug: "save-jira-ticket",
      label: "Save Ticket",
      description:
        "Save a Jira ticket and its project to the Tickets page, or update it there",
      category: "Jira",
      stepFunction: "saveJiraTicketStep",
      stepImportPath: "save-jira-ticket",
      outputFields: [
        { field: "key", description: "Issue key" },
        { field: "summary", description: "Issue summary" },
        { field: "status", description: "Current status" },
        { field: "projectKey", description: "Project key" },
        { field: "projectName", description: "Project name" },
        { field: "isNew", description: "True when it wasn't saved before" },
        { field: "url", description: "URL to view the issue" },
      ],
      configFields: [
        {
          key: "issueKey",
          label: "Issue Key",
          type: "template-input",
          placeholder: "PROJ-123 or {{NodeName.key}}",
          example: "PROJ-123",
          required: true,
        },
      ],
    },
    {
      slug: "remove-jira-ticket",
      label: "Remove Ticket",
      description:
        "Remove a Jira ticket from the Tickets page. The ticket in Jira stays as it is.",
      category: "Jira",
      stepFunction: "removeJiraTicketStep",
      stepImportPath: "remove-jira-ticket",
      outputFields: [
        { field: "key", description: "Issue key" },
        { field: "removed", description: "False when it wasn't on the page" },
      ],
      configFields: [
        {
          key: "issueKey",
          label: "Issue Key",
          type: "template-input",
          placeholder: "PROJ-123 or {{NodeName.key}}",
          example: "PROJ-123",
          required: true,
        },
      ],
    },
    {
      slug: "search-jira-issues",
      label: "Search Issues",
      description: "Find Jira issues with a JQL query",
      category: "Jira",
      stepFunction: "searchJiraIssuesStep",
      stepImportPath: "search-jira-issues",
      outputFields: [
        {
          field: "issues",
          description:
            "Array of issues (key, summary, description, status, assignee, url)",
        },
        { field: "count", description: "Number of issues returned" },
        {
          field: "nextPageToken",
          description: "Token for the next page, if there are more results",
        },
      ],
      configFields: [
        {
          key: "jql",
          label: "JQL Query",
          type: "template-textarea",
          placeholder:
            "project in (PROJ, OTHER) AND status != Done ORDER BY created DESC",
          example: "project = PROJ AND statusCategory != Done",
          rows: 3,
          required: true,
        },
        {
          key: "maxResults",
          label: "Results to return (up to 500)",
          type: "number",
          min: 1,
          defaultValue: "25",
        },
        {
          key: "nextPageToken",
          label: "Page Token",
          type: "template-input",
          placeholder: "{{PreviousSearch.nextPageToken}}",
        },
      ],
    },
    {
      slug: "update-jira-issue",
      label: "Update Issue",
      description: "Update fields on a Jira issue",
      category: "Jira",
      stepFunction: "updateJiraIssueStep",
      stepImportPath: "update-jira-issue",
      outputFields: [
        { field: "key", description: "Issue key" },
        { field: "updatedFields", description: "Names of the fields changed" },
        { field: "url", description: "URL to view the issue" },
      ],
      configFields: [
        {
          key: "issueKey",
          label: "Issue Key",
          type: "template-input",
          placeholder: "PROJ-123 or {{NodeName.key}}",
          example: "PROJ-123",
          required: true,
        },
        {
          key: "summary",
          label: "Summary",
          type: "template-input",
          placeholder: "Leave empty to keep the current summary",
        },
        {
          key: "description",
          label: "Description",
          type: "template-textarea",
          placeholder: "Replaces the description. Leave empty to keep it.",
          rows: 5,
        },
        {
          key: "priority",
          label: "Priority",
          type: "template-input",
          placeholder: "Highest, High, Medium, Low, Lowest",
        },
        {
          key: "assigneeAccountId",
          label: "Assignee Account ID",
          type: "template-input",
          placeholder: "Account ID, or 'unassigned' to clear",
        },
        {
          key: "labels",
          label: "Labels",
          type: "template-input",
          placeholder: "Replaces all labels. Comma separated.",
        },
      ],
    },
    {
      slug: "add-jira-comment",
      label: "Add Comment",
      description: "Add a comment to a Jira issue",
      category: "Jira",
      stepFunction: "addJiraCommentStep",
      stepImportPath: "add-jira-comment",
      approval: {
        wording: {
          verb: "Add",
          doing: "Adding",
          done: "added",
          one: "Jira comment",
          many: "Jira comments",
        },
        consequence: "Comments can be deleted, but people are notified at once",
        isFinal: false,
        targetFields: ["issueKey"],
        editableFields: ["body"],
      },
      outputFields: [
        { field: "id", description: "Comment ID" },
        { field: "issueKey", description: "Issue key" },
        { field: "author", description: "Comment author" },
        { field: "url", description: "URL to the comment" },
      ],
      configFields: [
        {
          key: "issueKey",
          label: "Issue Key",
          type: "template-input",
          placeholder: "PROJ-123 or {{NodeName.key}}",
          example: "PROJ-123",
          required: true,
        },
        {
          key: "body",
          label: "Comment",
          type: "template-textarea",
          placeholder:
            "Comment text or {{NodeName.text}}. Markdown works: ## heading, - [ ] checkbox, **bold**, `code`",
          example: "Deployed to staging.",
          rows: 4,
          required: true,
        },
      ],
    },
    {
      slug: "transition-jira-issue",
      label: "Transition Issue",
      description: "Move a Jira issue to another status",
      category: "Jira",
      stepFunction: "transitionJiraIssueStep",
      stepImportPath: "transition-jira-issue",
      outputFields: [
        { field: "key", description: "Issue key" },
        { field: "transitionName", description: "Transition that was applied" },
        { field: "status", description: "New status" },
        { field: "url", description: "URL to view the issue" },
      ],
      configFields: [
        {
          key: "issueKey",
          label: "Issue Key",
          type: "template-input",
          placeholder: "PROJ-123 or {{NodeName.key}}",
          example: "PROJ-123",
          required: true,
        },
        {
          key: "transition",
          label: "Transition or Status",
          type: "template-input",
          placeholder: "In Progress, Done, or a transition ID",
          example: "Done",
          required: true,
        },
        {
          key: "comment",
          label: "Comment",
          type: "template-textarea",
          placeholder: "Optional comment to add with the transition",
          rows: 3,
        },
      ],
    },
  ],
};

registerIntegration(jiraPlugin);
export default jiraPlugin;
