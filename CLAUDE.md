# Project Instructions

@AGENTS.md

AGENTS.md holds the rules (pnpm, checks, API routes, migrations, plugins). Read `plugins/AGENTS.md` before touching a plugin. This file adds how the code fits together and the traps.

## Tech Stack

TypeScript 6 (strict), Node 22, Next.js 16 App Router, React 19, Workflow SDK 5 (`workflow`), Postgres with Drizzle, Better Auth, Jotai, React Flow (`@xyflow/react`), Tailwind 4 with shadcn/ui.

## Build, Run and Test

- Dev: `pnpm dev` (regenerates the plugin registries first)
- Build: `pnpm build` (also migrates the database when `VERCEL_ENV=production`)
- Types: `pnpm type-check`. Lint: `pnpm check`, or `pnpm fix` to apply fixes
- Tests: `pnpm test:e2e`. Playwright only, one file: `e2e/workflow.spec.ts`. There are no unit tests, coverage or CI
- Environment variables go in `.env`, because Drizzle does not read `.env.local`

## Project Structure

- `app/api/`: route handlers, the only backend entry points
- `lib/workflow-executor.workflow.ts`: runs a workflow graph (`"use workflow"`)
- `lib/steps/`: built-in steps and `withStepLogging`
- `plugins/<name>/`: one folder per integration
- `lib/db/`: schema and queries. `groups.ts` holds all access rules
- `lib/workflow-store.ts`: editor state (Jotai atoms) and autosave
- `lib/workflow-codegen*.ts`, `lib/codegen-templates/`: export a workflow as code
- `lib/next-boilerplate/`: template for exported projects, not part of this app

## Conventions

- Files are kebab-case. Import with the `@/` alias, except inside a plugin folder
- Route handlers: get the session, check access, do the work in `try/catch`, return `NextResponse.json({ error }, { status })` on failure
- Check access with the helpers in `lib/db/groups.ts`, not by comparing `userId` alone, or group sharing breaks
- Steps return `{ success: false, error: { message } }` instead of throwing, and call services with `fetch`. Older exceptions, not to copy: Firecrawl and Superagent steps throw and return plain data, and v0 uses an SDK
- Commits go straight to `main` with short free-form messages. No PR workflow or commit format is detectable

## Generated Files

`pnpm discover-plugins` writes these. Never edit them by hand:

- Ignored by git: `lib/step-registry.ts`, `lib/codegen-registry.ts`, `lib/output-display-configs.ts`, `lib/types/integration.ts`
- Committed: `plugins/index.ts` and the README section between the `PLUGINS` markers

## Security Rules

- Never put credentials in step inputs or outputs, since both are logged. Pass `integrationId` and call `fetchCredentials` inside the step
- `fetchCredentials` does no access check. Routes that save or start a workflow must call `validateWorkflowIntegrations` first

## Traps

- References work only as `{{@nodeId:Label.field}}`. The executor leaves `{{Label.field}}` as plain text
- A step with several incoming connections runs once, when the first branch finishes. It does not wait for the others
- Changing the executor does not change exported code. Update the codegen files too
- Code export copies only `stepHandler` and types ending in `Result`, `CoreInput` or `Credentials`. Keep other helper types inside `stepHandler`
- Action slugs and step function names must be unique across all plugins
- Editor atoms survive navigation. Pages outside the editor must reset them with `resetEditorAtom`
- The root layout turns off pointer events and the body does not scroll. Normal pages need a `pointer-events-auto h-dvh overflow-y-auto` wrapper
- Biome skips `plugins/`, `components/ui/` and `components/ai-elements/`, so `pnpm fix` does not check them
