# Agent Instructions

## Package Management

This project uses **pnpm** as its package manager. Always use pnpm for all package operations:

- Installing packages: `pnpm add <package>`
- Running scripts: `pnpm <script-name>`
- **For shadcn/ui components**: Use `pnpm dlx shadcn@latest add <component>` (not `npx`)

Never use npm or yarn for this project.

---

When working on this project, always follow these steps before completing your work:

## 1. Type Check
```bash
pnpm type-check
```
Run TypeScript compiler to check for type errors. Fix any type errors that appear.

## 2. Fix Code
```bash
pnpm fix
```
This will automatically format and lint all code using Ultracite (combines formatting and linting with auto-fixes).

## 3. Fix Issues
If any of the above commands fail or show errors:
- Read the error messages carefully
- Fix the issues in the relevant files
- Re-run the commands to verify fixes
- Repeat until all checks pass

## Important Notes
- Never commit code with type errors or linting issues
- Run `pnpm fix` before making commits to ensure code is properly formatted and linted
- All checks must pass before work is considered complete

## Documentation Guidelines
- **No Emojis**: Do not use emojis in any code, documentation, or README files
- **No File Structure**: Do not include file/folder structure diagrams in README files
- **No Random Documentation**: Do not create markdown documentation files unless explicitly requested by the user. This includes integration guides, feature documentation, or any other .md files

## Component Guidelines
- **Use shadcn/ui**: Always use shadcn/ui components when available. Do not create custom components that duplicate shadcn functionality
- **Add Components**: Use `pnpm dlx shadcn@latest add <component>` to add new shadcn components as needed
- **No Native Dialogs**: Never use native `alert()` or `confirm()` dialogs. Always use shadcn AlertDialog, Dialog, or Sonner toast components instead

## Database Migrations
- **Generate Migrations**: Use `pnpm db:generate` to automatically generate database migrations from schema changes
- **Never Write Manual Migrations**: Do not manually create SQL migration files in the `drizzle/` directory
- **Workflow**: 
  1. Update the schema in `lib/db/schema.ts`
  2. Run `pnpm db:generate` to generate the migration
  3. Run `pnpm db:migrate` to apply the migration to the database
- **Never Run `pnpm db:push` on a Shared or Production Database**: It changes the schema without recording a migration, so the next production build fails on tables that already exist. Check which database `DATABASE_URL` points to first
- The migration generator will create properly formatted SQL files based on your schema changes

## Code Cleanliness
- **Remove Unused Code**: If a variable, import, or function is unused, remove it entirely. Do not prefix with underscore unless it's intentionally unused but required (e.g., function parameters)
- **Use Correct Jotai Hooks**: When working with Jotai atoms, use the appropriate hook based on usage:
  - `useAtom(atom)` - Use when you need both the value and setter
  - `useAtomValue(atom)` - Use when you only need to read the value
  - `useSetAtom(atom)` - Use when you only need the setter function
  - Never use `useAtom` if you're only using one part (getter or setter)

## API Architecture
- **Use API Routes**: This project uses API routes instead of Next.js server actions
- **API Client**: Always use the type-safe API client from `@/lib/api-client` for all backend calls
- **No Server Actions**: Do not create or use server actions (files with `"use server"` directive)
- **Import Pattern**: Import the API client as `import { api } from "@/lib/api-client"`
- **Available APIs**:
  - `api.ai.*` - AI operations (generate workflows)
  - `api.integration.*` - Test integration connections
  - `api.user.*` - User operations (get, update)
  - `api.vercelProject.*` - Vercel project integrations
  - `api.workflow.*` - Workflow CRUD and operations (create, update, delete, deploy, execute, etc.)
- **No Barrel Files**: Do not create barrel/index files that re-export from other files

## Plugin Guidelines
- **No SDK Dependencies**: Plugin step files must use `fetch` directly instead of SDK client libraries. Do not add npm package dependencies for API integrations.
- **No dependencies field**: Do not use the `dependencies` field in plugin `index.ts` files. All API calls should use native `fetch`.
- **Why**: Using `fetch` instead of SDKs reduces supply chain attack surface. SDKs have transitive dependencies that could be compromised.

## Step Output Format
All plugin steps must return a standardized output format:

```typescript
// Success
return { success: true, data: { id: "...", name: "..." } };

// Error
return { success: false, error: { message: "Error description" } };
```

- **outputFields** in plugin `index.ts` should reference fields without `data.` prefix (e.g., `{ field: "id" }` not `{ field: "data.id" }`)
- Template variables automatically unwrap: `{{GetUser.firstName}}` resolves to `data.firstName`
- Logs display only the inner `data` or `error` object, not the full wrapper


## ui-sdk
- **Before using ui-sdk**: Follow the `ui-sdk` skill if it is installed, and read `node_modules/@ui-sdk/react/docs/llms.txt`
- **To build a new component**: Also search `node_modules/@ui-sdk/react/docs/core.md` by heading, and read `rendering.md` next to it

## Running It Locally (Sandbox)
Verified in a fresh Ubuntu sandbox with no Postgres and no keys:

1. `pnpm install`. pnpm 12 adds a `packageManagerDependencies` block to `pnpm-lock.yaml`; revert it (`git checkout pnpm-lock.yaml`) unless the change is about dependencies.
2. Postgres: `sudo apt-get install -y postgresql`, `sudo pg_ctlcluster 18 main start`, then create a user and database (`sudo -u postgres psql -c "create user wb with password 'wb' superuser;" -c "create database workflow owner wb;"`).
3. Write `.env` (gitignored) with `DATABASE_URL=postgres://wb:wb@localhost:5432/workflow`, `BETTER_AUTH_URL=http://localhost:3000`, `BETTER_AUTH_SECRET=$(openssl rand -base64 32)` and `INTEGRATION_ENCRYPTION_KEY=$(openssl rand -hex 32)`.
4. `pnpm db:migrate`, then `pnpm dev` in the background. Open http://localhost:3000 and sign up: the first account needs no invite.
5. To get a workflow without dragging on the canvas, `POST /api/workflows/create` from the signed-in page (for example with `fetch` in the browser) with `name`, `nodes` and `edges` in the shape of `example-workflow.json`. A Manual trigger followed by an HTTP Request step to a public URL runs end to end; check the result in the Runs tab or in the `workflow_executions` and `workflow_execution_logs` tables.

Checks:
- `pnpm type-check` needs `lib/types/integration.ts`, which `pnpm discover-plugins` generates (`pnpm dev` runs it). Run it first in a fresh checkout.
- `pnpm test:e2e`: run `npx playwright install chromium` once. It reuses a running `pnpm dev`.
- `pnpm check` / `pnpm fix` currently fail: `npx ultracite@latest` asks for a Biome install, and the installed ultracite 6.5.1 config is rejected by the latest Biome (`useSortedClasses` is an unknown key). Neither Biome nor a pinned version is in the lockfile.

What can't be tried here:
- Plugin steps (Jira, GitHub, Slack, Linear and the rest) need a real connection, whose key is entered in the app and stored in the database. A sandbox has no such keys.
- The AI prompt on the canvas needs `AI_GATEWAY_API_KEY` in the server environment.
- Social sign-in (GitHub, Google, Vercel) needs OAuth apps; email and password sign-in works.
- The desktop app (`desktop/`, Tauri, macOS) is a separate pnpm project and needs Rust; it was not built here.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
