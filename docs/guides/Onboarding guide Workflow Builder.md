# Onboarding guide: Workflow Builder

25 Dec 2026 · @Marko Konsa

## Overview

Workflow Builder is a self-hosted visual editor for AI workflows. People drag steps onto a canvas, connect them to outside services, and start them by hand or from a webhook. Groups let teams share workflows and credentials. It began as Vercel’s workflow-builder-template.

## Tech stack

| Layer | Technology | Version |
| --- | --- | --- |
| Language | TypeScript (strict), Node | 6.0, 22 |
| Framework | Next.js App Router, React | 16.5, 19.3 |
| Workflow engine | Workflow SDK | 5.13 |
| Database | Postgres with Drizzle | drizzle-orm 0.45 |
| Sign-in | Better Auth | 1.7 |
| Editor | React Flow, Jotai | 12, 3 |
| UI | Tailwind, shadcn/ui | 4 |
| Lint and format | Biome through Ultracite | 6.5 |
| Tests | Playwright | 1.66 |

There is no CI configuration in the repository. Vercel is the only hosting target that is set up.

## Architecture

It is one full-stack Next.js app with REST route handlers and no server actions. Four parts matter most:

1. **Editor.** React Flow draws the canvas. Jotai atoms in `lib/workflow-store.ts` hold its state and save changes automatically.
2. **API.** Handlers in `app/api/` check the session and group access, then read or write Postgres. The browser mostly calls them through `lib/api-client.ts`.
3. **Executor.** `lib/workflow-executor.workflow.ts` walks the graph as a durable workflow and runs each step.
4. **Plugins.** Each folder in `plugins/` describes one service: its credentials, its actions and the form fields for them. A script turns those folders into the registries that the executor reads.

A workflow’s nodes and edges are stored as JSON on its row in the `workflows` table.

## Key entry points

- **Start page:** `app/page.tsx`, which shows `components/overview/overview-page.tsx`
- **Editor:** `app/workflows/[workflowId]/page.tsx`, and `app/workflows/new/page.tsx` for a new workflow
- **Run from the editor:** `app/api/workflow/[workflowId]/execute/route.ts`
- **Run from a webhook:** `app/api/workflows/[workflowId]/webhook/route.ts`
- **Data model:** `lib/db/schema.ts`
- **Access rules:** `lib/db/groups.ts`
- **Sign-in and invite-only registration:** `lib/auth.ts`
- **Plugin discovery:** `scripts/discover-plugins.ts`

## Directory map

| Directory | What is in it |
| --- | --- |
| `components/workflow/` | Canvas, toolbar, step settings and run history |
| `components/overlays/` | Dialogs for connections, groups, API keys and export |
| `components/ui/`, `components/ai-elements/` | Mostly shadcn/ui and canvas building blocks |
| `lib/steps/` | Built-in steps: HTTP Request, Database Query, Condition, Data Mapper |
| `lib/codegen-templates/` | Exported versions of the built-in steps |
| `lib/next-boilerplate/` | Template for exported projects, not part of the running app |
| `drizzle/` | Generated database migrations |
| `docs/` | Notes and guides |

## Request lifecycle: a webhook starts a workflow

1. A `POST` reaches the webhook route, which loads the workflow from Postgres.
2. The route hashes the `wfb_` API key and looks it up. A personal key must belong to the workflow’s owner. A group key must belong to a group that the workflow is shared with.
3. It checks that the trigger is a webhook, and that the workflow’s owner may use every connection in it.
4. It adds a `workflow_executions` row with status `running`, calls `start(executeWorkflow, …)` and returns the `executionId` without waiting for the run.
5. The executor starts at the trigger. Before each step it replaces `{{@nodeId:Label.field}}` references with earlier results.
6. Each plugin step loads its own credentials with `fetchCredentials(integrationId)`, so secrets never appear in step inputs. `withStepLogging` redacts and saves the step’s input and output.
7. When a step succeeds, everything connected after it starts in parallel. A Condition continues only when it is true.
8. At the end, the execution row is set to `success` or `error`.

The Run button follows the same path, with a session check in place of the API key.

## Conventions

- **Files** use kebab-case, and imports use the `@/` alias.
- **Errors in routes** are caught and returned as JSON with a status code. Steps return `{ success: false, error: { message } }`.
- **Plugins** call services with `fetch`, not SDKs. Older plugins break these rules: v0 uses an SDK, and Firecrawl and Superagent steps throw errors instead of returning them.
- **UI** uses shadcn/ui, and never native `alert()` or `confirm()`.
- **Tests** are browser tests in one file, `e2e/workflow.spec.ts`. There are no unit tests, so the executor and access rules have no direct coverage.
- **Git:** 32 commits, nearly all straight to `main` with short messages. A pull request workflow or commit format could not be detected.

## Common tasks

| Task | Command |
| --- | --- |
| Start the app | `pnpm dev` |
| Check types | `pnpm type-check` |
| Find or fix lint problems | `pnpm check`, `pnpm fix` |
| Run the browser tests | `pnpm test:e2e` |
| Create a migration, then apply it | `pnpm db:generate`, `pnpm db:migrate` |
| Add a plugin | `pnpm create-plugin` |
| Update the registries after a plugin change | `pnpm discover-plugins` |
| Build for production | `pnpm build` |

## Where to look

| I want to… | Look at… |
| --- | --- |
| Add an integration or action | `plugins/AGENTS.md`, with `plugins/jira/` as an example |
| Add a built-in step | `lib/steps/`, `SYSTEM_ACTIONS` in the executor, and `lib/codegen-templates/` |
| Change how workflows run | `lib/workflow-executor.workflow.ts` |
| Change who can see or edit something | `lib/db/groups.ts` |
| Add an endpoint | `app/api/`, then `lib/api-client.ts` |
| Change a table | `lib/db/schema.ts` |
| Change the step settings panel | `components/workflow/config/` |
| Change colors or fonts | `app/globals.css`, `lib/fonts.ts` |

## Traps

- **Joins don’t wait.** A step with several incoming connections runs once, when the first branch finishes.
- **Typed references don’t resolve.** Only references picked with `@` work. `{{Label.field}}` stays as plain text.
- **Export is separate code.** A change to the executor does not reach exported projects until the codegen files change too.
- **Generated files get overwritten.** `pnpm dev` rewrites the registries, `plugins/index.ts` and the plugin list in the README.
- **Editor state outlives the page.** Pages outside the editor must reset it with `resetEditorAtom`.
- **`pnpm fix` skips plugins.** Biome is set to ignore `plugins/`.
