# Workflow Builder

A visual builder for AI workflows that you host yourself. Drag steps onto a canvas, connect them to the services you use, and start them by hand or from a webhook. Teams share workflows and connections through groups.
- [Quick start](#quick-start)
- [How workflows work](#how-workflows-work)
- [Groups and access](#groups-and-access)
- [Connections and plugins](#connections-and-plugins)
- [Self-hosting](#self-hosting)
- [Create a plugin](#create-a-plugin)
- [Example: from Jira ticket to pull request](#example-from-jira-ticket-to-pull-request)
- [Example: keep track of Jira tickets](#example-keep-track-of-jira-tickets)
- [Custom projects and tickets](#custom-projects-and-tickets)
- [Known limitations](#known-limitations)

## Quick start

You need Node.js 22, [pnpm](https://pnpm.io) and a Postgres database.

```bash
git clone https://github.com/markokonsa/workflow-builder.git
cd workflow-builder
pnpm install
```

Create a file named `.env` in the project root. Use `.env` and not `.env.local`, because the migration command only reads `.env`.

```bash
DATABASE_URL=postgres://user:password@localhost:5432/workflow
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=            # openssl rand -base64 32
INTEGRATION_ENCRYPTION_KEY=    # openssl rand -hex 32
```

Create the tables and start the app:

```bash
pnpm db:migrate
pnpm dev
```

Open <http://localhost:3000> and sign up. The first account needs no invite. Everyone after that does.

## How workflows work

A workflow is a trigger followed by steps. When a step succeeds, every step connected after it runs. Steps on separate branches run in parallel.

**Triggers**

| Trigger | Starts when |
| --- | --- |
| Manual | You press Run |
| Webhook | Something sends a `POST` request to the workflow's URL with an API key |
| Schedule | Only in exported code. The builder saves the schedule but does not run it |

**Built-in steps** are HTTP Request, Database Query, Condition, Data Mapper and Update Ticket, which works on [custom tickets](#custom-projects-and-tickets). Steps after a Condition run only when it is true. To handle both outcomes, add two Conditions with opposite expressions. All other steps come from [plugins](#connections-and-plugins).

**Using data from earlier steps.** Type `@` in a field and pick a value from the menu. It is stored as `{{@nodeId:Label.field}}`. Typing `{{Label.field}}` by hand does not work, even though some placeholders show that form.

**Mapping a list.** The Data Mapper step goes through a list from an earlier step, such as Jira issues, and turns each item into a line of text or a new object. Pick the list with `@`, then write a template such as `- {{item.key}}: {{item.summary}} ({{item.assignee || Unassigned}})`. `item` is the current item, the part after `||` is used when the field is empty, and `{{index}}` is the item's number. Later steps use the result as `text`, or as `items` when the output is a list of objects. The mapper formats data only. It does not run other steps once per item.

**Running one step.** Right-click a step and choose **Run Only This Step**. A dialog asks for the values the step takes from earlier steps and for required settings that are empty. The step runs for real, but nothing connected after it starts. The **Runs** tab labels these runs with the step's name.

**Overview.** The start page lists the workflows of the group you are working in, and shows which ones are running and how the last run ended. It also lists your groups. It updates by itself every few seconds while something runs.

**Building with AI.** The prompt box on the canvas creates or edits a workflow from a description. It needs `AI_GATEWAY_API_KEY` on the server.

## Groups and access

Groups let people work on the same workflows without sharing passwords or tokens. A person can be in several groups, and switches between them in the user menu. New workflows are shared with the group you are working in.

### Roles

| | Member | Admin | Owner |
| --- | :---: | :---: | :---: |
| See the group's workflows and their runs | ✓ | ✓ | ✓ |
| Create, edit and run workflows, and approve waiting steps | | ✓ | ✓ |
| See custom projects and tickets, and sync Jira tickets | ✓ | ✓ | ✓ |
| Create, edit and delete custom projects and tickets | | ✓ | ✓ |
| See the saved notes, files and skills of linked repositories | ✓ | ✓ | ✓ |
| Add and remove files and skills of linked repositories | | ✓ | ✓ |
| Use the group's connections in workflows | ✓ | ✓ | ✓ |
| Add, view, edit and delete the group's connections | | ✓ | ✓ |
| Create and revoke the group's API keys | | ✓ | ✓ |
| Rename the group and change its logo | | ✓ | ✓ |
| Copy or reset the invite link | | ✓ | ✓ |
| Remove people and switch them between member and admin | | ✓ | ✓ |
| Add or remove owners, delete the group | | | ✓ |

A group always has at least one owner.

### Inviting people

1. Open the user menu, choose **Groups**, then **New Group**.
2. Open the group and copy its invite link.
3. Send the link. New people sign up through it, and people with an account join by opening it.

Registration is closed without a valid invite link. A link works for any number of people until you reset it, so reset it if it reaches someone it shouldn't.

### Sharing workflows

Use **Share with groups** in the workflow toolbar. Members can open a shared workflow and see its runs, but not change or run it, even when they created it. Owners and admins of the group can edit and run it. Only the person who created it can share it or make it public, and only while they can edit it. A workflow that is in no group belongs to the person who created it.

### Sharing connections

| | Group connection | Personal connection, shared |
| --- | --- | --- |
| How | Pick the group under **Belongs to** when you add it | Add it as **Only me**, then share it from the Connections list |
| Who can use it | Everyone in the group | Everyone in the groups you picked |
| Who can see and change its credentials | The group's owners and admins | Only you |
| If the group is deleted | It goes back to the person who added it | You keep it |

To run a shared workflow, a person needs access to every connection it uses. Group connections are the simplest way to make sure of that.

### API keys for webhooks

Create keys under **API Keys** in the user menu. The full key is shown once.

- A **personal key** starts the webhooks of workflows you own.
- A **group key** starts the webhook of any workflow shared with that group.

## Use it from an AI app (MCP)

The app is also an MCP server, so Claude Code, Cursor and other AI apps can read projects, tickets with their repository knowledge and files, diagrams and workflow runs, and start workflows. Open **Connected Apps** in the user menu for the address. For Claude Code:

```bash
claude mcp add --transport http workflow-builder https://workflows.example.com/api/mcp
```

Then run `/mcp` in Claude Code and sign in. Each person connects with their own account and sees what they see in the app, in the group they are working in. Members can only read. Any app can ask to connect, but it gets nothing until a person agrees. People can disconnect an app under **Connected Apps**.

The server needs an `https://` address in `BETTER_AUTH_URL`, or localhost. With any other address it is off, and the rest of the app works as usual.

## Connections and plugins

A plugin adds an outside service to the builder. Add your credentials once under **Connections** in the user menu, then pick that connection in any step. Credentials are encrypted in the database, and steps never fall back to the server's own keys, so each person or group pays for what they use.

### Included plugins and their actions

<!-- PLUGINS:START - Do not remove. Auto-generated by discover-plugins -->
- **AI Gateway**: Generate Text, Generate Image, Write Changelog, Write Commit Report
- **Bitbucket**: List Repositories, Get File Content, List Commits, Create Branch, List Pull Requests, Get Pull Request, Create Pull Request, Comment on Pull Request, Merge Pull Request
- **Blob**: Put Blob, List Blobs
- **Clerk**: Get User, Create User, Update User, Delete User
- **Coding Agents**: Explore Code, Save Knowledge, Draw Architecture, Review Ticket, Run Coding Agent, Build and Test Pull Request
- **Confluence**: Search Pages, Get Page, Create Page, Update Page, Add Page Comment
- **fal.ai**: Generate Image, Generate Video, Upscale Image, Remove Background, Image to Image
- **Firebase (FCM)**: Send Push Notification, Send Topic Notification
- **Firecrawl**: Scrape URL, Search Web
- **GitHub**: Create Issue, List Issues, Get Issue, Update Issue
- **Google Chat**: Send Message
- **Jira**: Create Issue, Get Issue, Save Ticket, Remove Ticket, Search Issues, Update Issue, Add Comment, Transition Issue
- **Linear**: Create Ticket, Find Issues
- **Perplexity**: Search Web, Ask Question, Research Topic
- **Resend**: Send Email
- **Slack**: Send Slack Message
- **Stripe**: Create Customer, Get Customer, Create Invoice
- **Superagent**: Guard, Redact
- **v0**: Create Chat, Send Message
- **Webflow**: List Sites, Get Site, Publish Site
<!-- PLUGINS:END -->

### What each connection needs

| Plugin | Credentials |
| --- | --- |
| AI Gateway | API key. The Coding Agents actions also need a Vercel access token, team ID, project ID and a Git access token |
| Bitbucket | Atlassian email and API token, or a workspace or repository access token. Default workspace is optional |
| Blob | Read/write token |
| Clerk | Secret key |
| Coding Agents | None of its own. Its steps use an AI Gateway connection |
| Confluence | Site URL, Atlassian email and API token |
| fal.ai | API key |
| Firebase (FCM) | Service account JSON. Project ID is optional |
| Firecrawl | API key |
| GitHub | Personal access token |
| Google Chat | Incoming webhook URL for the space |
| Jira | Site URL, Atlassian email and API token |
| Linear | API key. Team ID is optional |
| Perplexity | API key |
| Resend | API key and default sender |
| Slack | Bot token |
| Stripe | Secret key |
| Superagent | API key |
| v0 | API key |
| Webflow | API token |

The Database Query step uses a **Database** connection, which is a Postgres connection string.

When you edit a connection's credentials, fill in every field again. Saving replaces all of them.

## Self-hosting

You run your own copy and pay for your own hosting, database and AI use.

This is the short version. [Run your own copy](docs/guides/fork-and-deploy.md) goes through every step, including your own logo and colors.

### Deploy to Vercel

1. **Fork this repository** and import the fork as a new project in Vercel.
2. **Add a Postgres database.** Neon from the Vercel Marketplace sets `DATABASE_URL` for you. For any other provider, add `DATABASE_URL` yourself.
3. **Add the environment variables** below for Production. Set `BETTER_AUTH_URL` to the address people will use, such as `https://workflows.example.com`.
4. **Check system variables.** In the project's environment variable settings, make sure access to system environment variables is on. Workflow runs fail without it.
5. **Replace the trusted origins.** `trustedOrigins` in `brand/config.ts` lists the original author's domains. Remove them and add any extra domains of your own. The `BETTER_AUTH_URL` address is always trusted.
6. **Deploy to Production.** The build creates or updates the database tables. Preview deployments skip that step.
7. **Sign up straight away.** The first account is the only one that needs no invite, so claim it before you share the address. Then create a group and invite people.

### Environment variables

| Variable | Required | Purpose |
| --- | :---: | --- |
| `DATABASE_URL` | ✓ | Postgres connection string |
| `BETTER_AUTH_URL` | ✓ | Public address of the app |
| `BETTER_AUTH_SECRET` | ✓ | Signs sessions. `openssl rand -base64 32` |
| `INTEGRATION_ENCRYPTION_KEY` | ✓ | Encrypts connections. Must be 64 hex characters: `openssl rand -hex 32` |
| `NEXT_PUBLIC_APP_URL` | | Address used in invite links and link previews. Set it to the same value as `BETTER_AUTH_URL` |
| `AI_GATEWAY_API_KEY` | | Turns on the AI prompt box. Everyone who can sign in uses this key, and you pay for it |

Back up `INTEGRATION_ENCRYPTION_KEY`. If you lose or change it, saved connections can't be read and must be entered again.

### Sign-in with GitHub, Google or Vercel

Email and password works by default. To add a provider, list it and set its keys:

```bash
NEXT_PUBLIC_AUTH_PROVIDERS=email,github
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
NEXT_PUBLIC_GITHUB_CLIENT_ID=   # same value as GITHUB_CLIENT_ID
```

Use `GOOGLE_` or `VERCEL_` in place of `GITHUB_` for the others. New people still need an invite.

### Updating

Merge the latest changes from this repository into your fork and deploy to Production. New migrations run during the build. Back up the database first.

### Hosting somewhere other than Vercel

This isn't set up or tested here. Outside Vercel, the Workflow SDK needs its own storage and queue, such as the [Postgres World](https://workflow-sdk.dev/worlds/postgres). Its workflow routes have no authentication, so read its limitations first and restrict them yourself. You also need to run `pnpm db:migrate` yourself, because the build only does so for Vercel production deployments.

## Desktop app (Mac, first version)

The app in `desktop/` lets Claude work in a folder on your own computer. It reads files there freely and asks you before each edit, command and web request. It is a chat of its own: it doesn't know your workflows yet, and the web app doesn't change. Under **Tickets** it shows your Jira tickets.

You need Rust, Xcode's command line tools and an [Anthropic API key](https://platform.claude.com). Run `pnpm install` in this folder first, because the app uses the web app's components.

```bash
cd desktop && pnpm install && pnpm build
```

The app is then in `desktop/src-tauri/target/release/bundle/macos/`. While you change it, use `pnpm dev`. `pnpm test` checks the approvals and the tickets against a fake Claude API and a fake workflow builder, without a key or an account.

- **Your key** is kept in the macOS Keychain. What Claude reads goes to Anthropic, not through the workflow builder's server, and is billed to your key.
- **Commands** that you allow run as you, so they can also change things outside the folder.
- **Claude settings** of a project and of your own Claude Code (hooks, MCP servers, permission rules) aren't used.
- **Tickets** come from the workflow builder in `brand/config.ts`. Each person signs in to it once in their browser, and sees the tickets of the group they work in there, read with the Jira connection of that group. The app can only read. Its sign-in is kept in the Keychain, and can be ended in the app or in the web app under Connected Apps.
- **Sharing:** the app isn't signed, so macOS blocks it on other computers. It is built for the kind of processor it was built on. After you build it again, macOS asks if the new build may read the saved key.
- **In a fork,** change the name and identifier in `desktop/src-tauri/tauri.conf.json`, and the icons next to it.

## Create a plugin

Run the wizard. It asks for a service name and a first action, creates the files and registers the plugin:

```bash
pnpm create-plugin
```

```
plugins/discord/
  index.ts          Name, credential fields and actions
  credentials.ts    Type for the credentials
  icon.tsx          Icon
  test.ts           Runs when someone presses Test on a connection
  steps/
    send-discord-message.ts   One file per action
```

The example below posts a message to a Discord channel.

**1. Describe the plugin** in `index.ts`. The builder creates the connection form and the step's fields from this.

```ts
import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { DiscordIcon } from "./icon";

const discordPlugin: IntegrationPlugin = {
  type: "discord", // Same as the folder name
  label: "Discord",
  description: "Send messages to Discord channels",
  icon: DiscordIcon,

  formFields: [
    {
      id: "webhookUrl",
      label: "Webhook URL",
      type: "password",
      placeholder: "https://discord.com/api/webhooks/...",
      configKey: "webhookUrl",
      envVar: "DISCORD_WEBHOOK_URL", // Name the step reads it by
      helpText: "In Discord: channel settings, Integrations, Webhooks",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testDiscord } = await import("./test");
      return testDiscord;
    },
  },

  actions: [
    {
      slug: "send-discord-message",
      label: "Send Message",
      description: "Post a message to a Discord channel",
      category: "Discord",
      stepFunction: "sendDiscordMessageStep",
      stepImportPath: "send-discord-message",
      outputFields: [{ field: "id", description: "Message ID" }],
      configFields: [
        {
          key: "content",
          label: "Message",
          type: "template-textarea", // Accepts values from earlier steps
          example: "Deployment finished",
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(discordPlugin);

export default discordPlugin;
```

**2. Name the credentials** in `credentials.ts`, using the `envVar` names:

```ts
export type DiscordCredentials = {
  DISCORD_WEBHOOK_URL?: string;
};
```

**3. Write the step** in `steps/send-discord-message.ts`:

```ts
import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { DiscordCredentials } from "../credentials";

type SendDiscordMessageResult =
  | { success: true; data: { id: string } }
  | { success: false; error: { message: string } };

// The keys match configFields in index.ts
export type SendDiscordMessageCoreInput = {
  content: string;
};

export type SendDiscordMessageInput = StepInput &
  SendDiscordMessageCoreInput & { integrationId?: string };

async function stepHandler(
  input: SendDiscordMessageCoreInput,
  credentials: DiscordCredentials
): Promise<SendDiscordMessageResult> {
  const url = credentials.DISCORD_WEBHOOK_URL;
  if (!url) {
    return {
      success: false,
      error: { message: "Add a Discord connection to this step" },
    };
  }

  try {
    const response = await fetch(`${url}?wait=true`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: input.content }),
    });
    if (!response.ok) {
      return {
        success: false,
        error: { message: `Discord returned HTTP ${response.status}` },
      };
    }
    const message = (await response.json()) as { id: string };
    return { success: true, data: { id: message.id } };
  } catch (error) {
    return {
      success: false,
      error: { message: error instanceof Error ? error.message : String(error) },
    };
  }
}

export async function sendDiscordMessageStep(
  input: SendDiscordMessageInput
): Promise<SendDiscordMessageResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}

export const _integrationType = "discord";
```

**4. Check the credentials** in `test.ts`:

```ts
export async function testDiscord(credentials: Record<string, string>) {
  try {
    const response = await fetch(credentials.DISCORD_WEBHOOK_URL);
    return response.ok
      ? { success: true }
      : { success: false, error: `Discord returned HTTP ${response.status}` };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
```

**5. Register and try it.** Replace the generated icon in `icon.tsx`, then run:

```bash
pnpm discover-plugins   # Also updates the plugin list in this README
pnpm type-check
pnpm dev
```

### Rules that are easy to miss

- **Return errors, don't throw them.** Return `{ success: false, error: { message } }`.
- **Call APIs with `fetch`.** Don't add an SDK for a plugin.
- **Keep action slugs and step function names unique across all plugins.** That is why this one is `send-discord-message` and not `send-message`.
- **Put helper types inside `stepHandler`.** Code export copies only that function and types whose names end in `Result`, `CoreInput` or `Credentials`.

[plugins/AGENTS.md](plugins/AGENTS.md) covers every field type, conditional fields and field groups. [plugins/jira](plugins/jira) is a good larger example.

## Example: from Jira ticket to pull request

This workflow takes a Jira ticket and has an AI step read the repository, starting with its `docs` folder, to work out how to build it. If a business decision is missing, it asks about that in Jira. Otherwise it hands the ticket and a plan to a coding agent, which opens a pull request. A testing agent then tests it, comments what it found, and sends problems back to the coding agent until testing passes.

```mermaid
flowchart LR
  A[Webhook] --> B[Get ticket<br/>Jira]
  B --> C[Review Ticket<br/>Vercel Sandbox]
  C --> D{Ready?}
  C --> E{Not ready?}
  D --> F
  subgraph F[Build and Test Pull Request]
    direction LR
    P[Coding agent<br/>opens pull request] --> T[Testing agent<br/>comments on it]
    T -->|problems| X[Coding agent<br/>fixes them]
    X --> T
  end
  F --> G[Comment with result<br/>Jira]
  E --> H[Ask business questions<br/>Jira]
```

The AI steps run Claude Code in a [Vercel Sandbox](https://vercel.com/docs/sandbox). Review Ticket can only read the repository. It finds the code itself and asks only what the ticket, its comments, the docs and the code leave open about the business. The coding agent clones the repository, does the work and pushes a branch named `agent/...`.

Build and Test Pull Request is one step that contains the whole loop, because connections on the canvas can't go back to an earlier step:

1. The coding agent builds the ticket, and the step opens a pull request.
2. A testing agent checks out the pull request in a new sandbox, runs the project's checks and tries the change. The step posts its findings as a comment.
3. If there are problems, the coding agent fixes them on the same branch and testing runs again.
4. It ends when testing passes, when the coding agent changes nothing, or after the last testing round. The default is 3 rounds. *passed* is true only when testing passed.

While an agent works, the workflow is paused on a [webhook](https://workflow-sdk.dev/docs/foundations/hooks) and uses no compute. The sandbox calls it when the agent is done. The workflow also looks every 5 minutes, so a crashed agent doesn't leave it waiting.

> This workflow has been run against simulated Jira, AI Gateway and Vercel responses, not the live services. Try it on a test repository first.

### 1. Add two connections

- **Jira:** site URL, Atlassian email and API token.
- **AI Gateway:** the API key plus the Vercel and Git fields. The Git token needs write access to the repository and its pull requests. Limit it to the repositories you want the agent to change.

If the workflow is for a group, set **Belongs to** to that group for both.

### 2. Create the workflow

Build it by hand from this table. Type `@` to insert the values shown in *italics*.

| Step | Action | Settings |
| --- | --- | --- |
| TicketWebhook | Webhook trigger | Request schema: `ticket_id`, `repository_url` and `base_branch`, all strings |
| GetTicket | Jira: Get Issue | Issue key: *TicketWebhook.ticket_id* |
| ReviewTicket | Coding Agents: Review Ticket | Title: *GetTicket.key* *GetTicket.summary*. Description: *GetTicket.description*. Comments: *GetTicket.comments*. Repository and branch from *TicketWebhook*. Docs folder: `docs` |
| IsReady | Condition | *ReviewTicket.ready* `=== true` |
| BuildPullRequest | Coding Agents: Build and Test Pull Request | Title: *GetTicket.key* *GetTicket.summary*. Description: *GetTicket.description*. Coding instructions: *ReviewTicket.plan*. Repository and base branch from *TicketWebhook*. Testing rounds: `3` |
| CommentResult | Jira: Add Comment | A heading, *BuildPullRequest.pullRequestUrl*, *BuildPullRequest.passed*, *BuildPullRequest.summary* and *BuildPullRequest.problems* |
| NotReady | Condition | *ReviewTicket.ready* `=== false` |
| AskForDetails | Jira: Add Comment | A heading and *ReviewTicket.questions* |

Or open the builder, sign in, and paste this script into the browser console. It creates the same workflow in your current group and opens it, without running it.

<details>
<summary>Script that creates the workflow</summary>

```js
(async () => {
  const schema = (fields) =>
    JSON.stringify(
      Object.entries(fields).map(([name, type]) => ({ id: name, name, type }))
    );
  const node = (id, label, x, y, config, type = "action") => ({
    id,
    type,
    position: { x, y },
    data: { label, type, config, status: "idle" },
  });
  const edge = (source, target) => ({
    id: `${source}-${target}`,
    source,
    target,
    type: "animated",
  });

  const workflow = {
    name: "Jira ticket to pull request",
    description:
      "Reviews a Jira ticket against the repository, then has agents build and test a pull request or asks business questions.",
    nodes: [
      node("webhook", "TicketWebhook", 0, 0, {
        triggerType: "Webhook",
        webhookSchema: schema({
          ticket_id: "string",
          repository_url: "string",
          base_branch: "string",
        }),
      }, "trigger"),
      node("ticket", "GetTicket", 300, 0, {
        actionType: "jira/get-jira-issue",
        issueKey: "{{@webhook:TicketWebhook.ticket_id}}",
      }),
      node("review", "ReviewTicket", 600, 0, {
        actionType: "coding-agents/review-ticket",
        ticketTitle:
          "{{@ticket:GetTicket.key}} {{@ticket:GetTicket.summary}}",
        ticketDescription: "{{@ticket:GetTicket.description}}",
        ticketComments: "{{@ticket:GetTicket.comments}}",
        repositoryUrl: "{{@webhook:TicketWebhook.repository_url}}",
        baseBranch: "{{@webhook:TicketWebhook.base_branch}}",
        docsPath: "docs",
        agentModel: "anthropic/claude-sonnet-5.6",
        reviewTimeoutMinutes: "4",
      }),
      node("ready", "IsReady", 900, -150, {
        actionType: "Condition",
        condition: "{{@review:ReviewTicket.ready}} === true",
      }),
      node("build", "BuildPullRequest", 1200, -150, {
        actionType: "coding-agents/build-and-test-pull-request",
        ticketTitle:
          "{{@ticket:GetTicket.key}} {{@ticket:GetTicket.summary}}",
        ticketDescription: "{{@ticket:GetTicket.description}}",
        agentInstructions:
          "Plan from a review of the repository:\n{{@review:ReviewTicket.plan}}",
        repositoryUrl: "{{@webhook:TicketWebhook.repository_url}}",
        baseBranch: "{{@webhook:TicketWebhook.base_branch}}",
        agentModel: "anthropic/claude-opus-5.6",
        testModel: "anthropic/claude-sonnet-5.6",
        maxTestRounds: "3",
        timeoutMinutes: "30",
      }),
      node("comment", "CommentResult", 1500, -150, {
        actionType: "jira/add-jira-comment",
        issueKey: "{{@ticket:GetTicket.key}}",
        body: "## Pull request opened\n{{@build:BuildPullRequest.pullRequestUrl}}\n**Testing passed:** {{@build:BuildPullRequest.passed}}\n\n{{@build:BuildPullRequest.summary}}\n\n{{@build:BuildPullRequest.problems}}",
      }),
      node("not-ready", "NotReady", 900, 150, {
        actionType: "Condition",
        condition: "{{@review:ReviewTicket.ready}} === false",
      }),
      node("ask", "AskForDetails", 1200, 150, {
        actionType: "jira/add-jira-comment",
        issueKey: "{{@ticket:GetTicket.key}}",
        body: "## Questions before work can start\nTick an option, or reply with the question number and your answer.\n\n{{@review:ReviewTicket.questions}}",
      }),
    ],
    edges: [
      edge("webhook", "ticket"),
      edge("ticket", "review"),
      edge("review", "ready"),
      edge("ready", "build"),
      edge("build", "comment"),
      edge("review", "not-ready"),
      edge("not-ready", "ask"),
    ],
  };

  const call = async (url, options) => {
    const response = await fetch(url, options);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
    return body;
  };

  // Pick the connection when there is exactly one of that type
  const connections = await call("/api/integrations");
  for (const { data } of workflow.nodes) {
    const plugin = data.config.actionType?.split("/")[0];
    // Coding Agents steps use an AI Gateway connection
    const type = plugin === "coding-agents" ? "ai-gateway" : plugin;
    if (type !== "jira" && type !== "ai-gateway") continue;
    const matches = connections.filter((c) => c.type === type);
    if (matches.length === 1) data.config.integrationId = matches[0].id;
    else console.warn(`${data.label}: choose a ${type} connection yourself`);
  }

  const created = await call("/api/workflows/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(workflow),
  });
  location.href = `/workflows/${created.id}`;
})().catch((error) => console.error("Could not create it:", error.message));
```

</details>

### 3. Start it

Create an API key, copy the webhook URL from the trigger step, and send a request:

```bash
curl -X POST https://workflows.example.com/api/workflows/WORKFLOW_ID/webhook \
  -H "Authorization: Bearer wfb_your_key" \
  -H "Content-Type: application/json" \
  -d '{
    "ticket_id": "PROJ-123",
    "repository_url": "https://github.com/your-org/your-repo",
    "base_branch": "main"
  }'
```

It answers right away with an `executionId`. Follow each step in the workflow's **Runs** tab.

### Good to know

- **Jira comments accept Markdown.** Headings, lists, checklists, bold, code and links are turned into Jira formatting. If Jira refuses the checkboxes, they are posted as bullets.
- **Start it again after the questions are answered.** Answer in the ticket's comments and send the same request. The review reads the comments, so it doesn't ask again. Nothing restarts it by itself.
- **The review is as good as the docs.** Put business rules, terms and a short map of the screens in the repository's `docs` folder. Change **Docs Folder** if yours is elsewhere.
- **The review has 4 minutes by default.** For a large repository, raise the time limit. Vercel stops the step after 5 minutes in total on Hobby and about 13 on Pro. If the review fails, the run stops and nothing is posted in Jira.
- **The run stays open until testing ends.** Each agent shows up as its own line in the **Runs** tab. If an agent crashes or runs out of time, the run fails and says so on the pull request.
- **Local runs notice later.** A sandbox can't reach `localhost`, so there the workflow finds out on its 5-minute check. On a deployment, `BETTER_AUTH_URL` must be reachable from the internet.
- **Say how to test.** The testing agent has no access to your services or secrets. Describe how to run and test the project in its README or docs, or in the step's **Testing Instructions**.
- **Passing is not approval.** An agent did the testing, and nothing is merged for you.
- **Ticket text reaches the agent.** Anyone who can edit or comment on the ticket can influence what it does. Your tokens are not passed to the agents, but always review the pull request before you merge it.
- **You pay for each run,** both AI Gateway use and sandbox time. Every agent gets its own sandbox, which is stopped as soon as it is done. With 3 testing rounds there are at most 6 agents after the review: 1 build, 3 tests and 2 fixes. Each stops at the time limit, which is 30 minutes here.
- **Repositories** must be on GitHub or Bitbucket Cloud.

### Ideas for changing it

- Replace the Jira steps with Linear or GitHub issues.
- Add a Slack message after CommentResult.
- To only open a pull request, without testing and without waiting for it, use Run Coding Agent instead.
- If your documentation is in Confluence, add a Search Pages step before ReviewTicket and pass the result in its extra instructions.

## Example: keep track of Jira tickets

Jira calls one address each time a ticket changes, for all groups. The app starts the tracking workflow of each group, which saves tickets that have a certain label, with their project, in the app's database. A ticket that loses the label is removed again. The **Tickets** page lists them by project, and you validate one when you need to.

```mermaid
flowchart LR
  A["/api/webhooks/jira-tickets"] --> B[Get ticket<br/>Jira]
  A -.-> G[Workflows of<br/>other groups]
  B --> C{Has the label?}
  C -->|yes| D[Save Ticket]
  C -->|no| H[Remove Ticket]
  D --> E[Tickets page]
  H --> E
  E -.->|Validate, by hand| F[Review Ticket<br/>and comment in Jira]
```

In each group:

1. Add a **Jira** connection, and an **AI Gateway** connection for the validation. Both are described in the example above.
2. Open **Tickets** and choose **Add example workflows**. This creates *Track Jira tickets* and *Validate Jira ticket*. A connection is filled in when there is exactly one of its type, otherwise choose it in the steps.
3. The label is `ai-ready`. To use another one, change it in both the **HasLabel** and the **NoLabel** step.

Once for each Jira site:

1. Create an API key. A group key keeps working when a person leaves. The group, or the person, needs a Jira connection that can open every project you want to track.
2. In Jira, add an automation rule that starts when a ticket is created or updated, including its labels, and has the action **Send web request**. **Connect Jira** on the Tickets page shows the values to copy:
   - URL: `https://workflows.example.com/api/webhooks/jira-tickets`. Method: POST
   - Header: `Authorization` with the value `Bearer wfb_your_key`
   - Body: custom data, `{ "ticket_id": "{{issue.key}}", "ticket_url": "{{issue.url}}" }`

Use an automation rule and not a webhook from Jira's system settings, because the app needs the `Authorization` header. The answer has the number of workflows that were `started`.

Good to know:

- **Which workflows start:** every workflow with a webhook trigger and a Save Ticket step, if the connection in that step can open the ticket. Steps you add to it run for every group's calls too.
- **One copy per ticket.** All groups share it, so it is as new as the last change that any of them saved.
- **Removing the label removes the ticket** from the Tickets page, for everyone who sees it through the connection in the **RemoveTicket** step. Groups that saved it with another connection keep it. Adding the label again saves it again. Nothing changes in Jira. If two workflows use the same connection with different labels, one can remove what the other saved, so give them separate connections.
- **Access follows the Jira connection.** A group sees a ticket when its own workflow saved it and its connection can still open it. Each call checks this again, so a ticket that moves to a closed project disappears for that group.
- **A workflow's own address still works,** but it starts only that workflow and doesn't check the access of other groups. They don't see the ticket's new version until the shared address is called.
- **Sync** next to a ticket gets its newest title, description, labels and status from Jira right away. It only reads from Jira. A ticket that lost its label is updated but stays on the page, because only your workflow knows which label counts. It leaves the page the next time Jira calls about it.
- **Labels with some words never match.** Conditions refuse text that contains `import`, `process`, `document`, `global` or `window`, so a label such as `important` doesn't work.

## Custom projects and tickets

For work that isn't in Jira, choose **New project** under **Projects**. A custom project has its own tickets, with a title, a description and the status To Do, In Progress or Done. Repositories are linked the same way as for a Jira project. Custom tickets are also on the **Tickets** page, marked **Custom**. They can only be in custom projects.

**Start** and **Validate** send a workflow the same fields as for a Jira ticket: `ticket_id`, `ticket_title`, `ticket_description`, `ticket_url`, `project_key`, `repository_url`, `base_branch` and `repositories`. Two things are different:

- **Jira steps fail for a custom ticket.** Use the title and description from the trigger instead of Get Issue. For a workflow that handles both, add the field `ticket_source` to the trigger. It is `jira` or `custom`, so a Condition such as *Trigger.ticket_source* `=== "custom"` can choose the path.
- **Update Ticket** sets the status and adds a comment. Give it the trigger's `ticket_url`. It can only change tickets of a group that the workflow is shared with. A workflow in no group can change those that its creator can edit.

## Example: read a repository when it is linked

Linking a repository to a project starts a workflow that reads the code and saves what it learns. Review Ticket, Run Coding Agent and Build and Test Pull Request get those notes each time they work on that repository, so they start with an overview.

```mermaid
flowchart LR
  A[Webhook<br/>repository linked] --> B[Explore Code<br/>Vercel Sandbox]
  B --> C[Save Knowledge<br/>Vercel Drive]
  C -.-> D[Review Ticket<br/>and coding agents]
```

1. Add an **AI Gateway** connection with all of its fields, as in the first example.
2. Open a project under **Projects** and choose **Add workflow** below its repositories. This creates *Initialize project*. If you have more than one AI Gateway connection, choose one in both steps.
3. Link a repository. Its status is shown in the list. The book button shows what was saved, and **Read the code again** there replaces it. This also works for repositories that were linked earlier.

Good to know:

- **Which workflow starts:** the oldest one in the group that has a webhook trigger and a Save Knowledge step, and that doesn't need a ticket. You can add steps to it, such as a message to Slack.
- **Where it is saved:** on a [Vercel Drive](https://vercel.com/docs/drives) named `repository-knowledge`, in the Vercel project of the connection, with one Markdown file per repository. Reading the code again replaces the file.
- **Who can see it:** everyone in the group, on the project page, for repositories linked to that project. It is read with the AI Gateway connections of the group. When they have different Vercel projects, the newest file is shown.
- **Use the same Vercel project everywhere.** A step only finds the notes when its connection has the same Vercel project as the one that saved them. Without notes it works as before.
- **Notes get old.** They name the commit they describe, and agents are told to trust the code over the notes. Nothing updates them by itself.
- **Unlinking keeps the file.** Delete it from the drive if you no longer want it.
- **Add your own files and skills:** the view behind the book button has a second tab for them. Owners and admins add files, write a skill, or upload a `SKILL.md`, .zip or .skill file. They are stored in the database per group and repository, up to 3 MB each and 20 MB per repository, so reading the code again doesn't touch them and other groups don't see them. A run gets those of the groups its workflow is in, while the repository is linked to a project there. Run Coding Agent and Build and Test Pull Request get both. Review Ticket gets only the files. Explore Code gets neither, because other groups can read its result.
- **Every link costs a run,** both AI Gateway use and sandbox time.

## Example: draw the architecture of a repository

An agent reads a repository and draws how it is built: the parts, what connects them, and the outside services. The result is a normal diagram on the **Diagrams** page, so you can move, rename and add things afterwards.

```mermaid
flowchart LR
  A[Webhook<br/>repository_url, base_branch] --> B[Draw Architecture<br/>Vercel Sandbox]
  B --> C[Save Diagram]
  C --> D[Diagrams page]
```

1. Add an **AI Gateway** connection with all of its fields, as in the first example.
2. Open **Diagrams** and choose **From a repository**. The first time, this adds the workflow *Draw architecture*. If you have more than one AI Gateway connection, choose one in its DrawArchitecture step and draw the repository again.
3. Enter the repository's address. The page shows that it is being drawn, and adds the diagram when it is done.

Good to know:

- **Other ways to start it:** **Start workflow** on a project page, or a call to its webhook.
- **Drawing it again adds a new diagram.** Nothing is ever replaced, so changes made by hand are safe. Delete the ones you don't need.
- **Which group gets it:** the group the workflow is shared with. If there are several, the one that the person who started it is working in.
- **To steer it,** use **Extra Instructions** in the DrawArchitecture step, such as "only the payment flow".
- **The agent only names boxes and arrows.** The app places them, so the layout is always readable but not always how you would draw it.
- **If knowledge was saved for the repository,** the agent starts with it. Added files and skills are not used.
- **Every diagram costs a run,** both AI Gateway use and sandbox time.

## Example: write a changelog

Writes what changed in a project between two dates, from finished Jira tickets, merged Bitbucket pull requests and commits. Each change is listed once, with links to where it comes from.

```mermaid
flowchart LR
  A[Webhook<br/>project_key, repositories,<br/>since, until, version] --> B[Search Issues<br/>Jira]
  B --> C[List Pull Requests<br/>Bitbucket]
  C --> D[List Commits<br/>Bitbucket]
  D --> E[Write Changelog<br/>AI Gateway]
```

1. Add a **Jira**, a **Bitbucket** and an **AI Gateway** connection. The AI Gateway one only needs its API key.
2. Open a Jira project under **Projects**, link its repositories and choose **Write changelog**. The first time, this adds the workflow *Write changelog*. If you have more than one connection of a type, choose one in the steps and start again.
3. Open the workflow's **Runs** tab to read, copy or download the result.

Good to know:

- **How changes are joined:** a pull request belongs to a ticket when its title, branch or description has the ticket's key, and a commit when its message has it. Merge commits are skipped when their pull request is in the list.
- **Links are never made up.** The model only says which changes an entry is about, and the app adds the links. An entry about no known change is dropped.
- **Check what was left out.** The result lists every change without an entry, and repositories that could not be read completely.
- **Which date counts:** for a ticket, when its status last moved to a done one. For a pull request, when it was merged. For a commit, its own date, on the main branch of the repository. Days are in UTC, but for tickets in the time zone of the Jira account.
- **Other lists work too.** Write Changelog reads any list whose items have fields such as `key` or `number` and `title`, for example from Linear or GitHub issues. There are no steps for GitHub commits and pull requests yet.
- **To publish it,** add a step after WriteChangelog, such as Confluence's Create Page or a chat message, and use its `document`.

## Example: send a report of the latest commits

Writes what was done in one or more repositories, and sends it to a chat.

```mermaid
flowchart LR
  A[Manual] --> B[List Commits<br/>Bitbucket]
  B --> C[Write Commit Report<br/>AI Gateway]
  C --> D[Send Message<br/>Google Chat]
```

1. In List Commits, enter the repositories and set **Updated From**, for example to `24h`, `today`, `week` or a date. Raise **Results per repository** if the report says that it is not complete.
2. In Write Commit Report, type `@` in **Commits** and pick the List Commits step itself, not one of its fields. The report then also says which repositories could not be read completely.
3. In Send Message, use the `document` of Write Commit Report.

Links, commit counts and dates come from the commits, not from the model. The run lists every commit that the report doesn't mention.

## Known limitations

- Schedule triggers don't run in the builder.
- Explore Code, Draw Architecture, Save Knowledge, Write Changelog, Write Commit Report, Build and Test Pull Request, Save Ticket, Remove Ticket, Update Ticket and Save Diagram do nothing in exported code. The export only has an empty placeholder for them.
- Exporting a workflow as code is experimental. Steps that use values from earlier steps need fixing by hand in the exported project.
- There is no import button for workflows. Use `POST /api/workflows/create` while signed in, as the script above does.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Registers plugins and starts the app |
| `pnpm build` | Production build. Also migrates the database on Vercel production |
| `pnpm type-check` | Checks types |
| `pnpm check` / `pnpm fix` | Finds or fixes lint and formatting problems |
| `pnpm create-plugin` | Creates a plugin |
| `pnpm discover-plugins` | Registers plugins after a change |
| `pnpm db:generate` / `pnpm db:migrate` | Creates a migration after a schema change, or applies migrations |
| `pnpm test:e2e` | Runs the Playwright tests |

