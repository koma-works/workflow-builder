# Run your own copy

How to take this repository, put your own name and design on it, and run it on your own Vercel account. Nothing is shared with the original installation: you get your own database, keys and bills.

1. [Copy the repository](#1-copy-the-repository)
2. [Make it yours](#2-make-it-yours)
3. [Create the Vercel project](#3-create-the-vercel-project)
4. [First sign-in](#4-first-sign-in)
5. [Turn on the AI and agent features](#5-turn-on-the-ai-and-agent-features)
6. [Database migrations](#6-database-migrations)
7. [Before you invite everyone](#7-before-you-invite-everyone)

## What you need

| Service | Needed for | Notes |
| --- | --- | --- |
| GitHub organization | The code | |
| Vercel **Pro** team | Hosting and running workflows | Hobby [can't deploy a private repository of an organization](https://vercel.com/docs/git#using-hobby-teams) |
| Postgres database | Accounts, workflows, encrypted connections | Neon from the Vercel Marketplace is the simplest |
| Vercel AI Gateway | AI steps, coding agents, the AI prompt box | Optional. [Paid per use with credits](https://vercel.com/docs/ai-gateway/pricing) |
| Vercel Sandbox | Coding agents | Optional. Nothing to install, [billed per use](https://vercel.com/docs/sandbox/pricing) |
| Vercel Drives | What agents remember about a repository | Optional. The drive is created on first use, [billed per use](https://vercel.com/docs/drives/pricing) |
| Domain | A nicer address than `*.vercel.app` | Optional |

Vercel Workflows runs the workflows. It needs no setup, and is [billed per event and stored data](https://vercel.com/docs/workflows/pricing).

Jira, Bitbucket, Slack and the other services are not part of the deployment. People add those credentials in the app, under **Connections**.

## 1. Copy the repository

Make an independent copy instead of using GitHub's Fork button. A fork of a private repository [is deleted if the original is deleted, and the original's owner can read it](https://docs.github.com/en/pull-requests/reference/forks).

Create an empty private repository in your organization, then:

```bash
git clone https://github.com/markokonsa/workflow-builder.git
cd workflow-builder
git remote rename origin upstream
git remote add origin https://github.com/YOUR-ORG/workflow-builder.git
git push -u origin main
```

To get later improvements, run `git fetch upstream` and `git merge upstream/main`.

Keep the `LICENSE` file. The code started as Vercel's Apache 2.0 template, and the license has to stay with it.

## 2. Make it yours

Almost everything is in the `brand` folder.

| What | Where |
| --- | --- |
| Name, browser title, description, addresses | `brand/config.ts` |
| Logo in the header, small square mark | `brand/logo.tsx` |
| Colors, corners, shadows | `brand/theme.css` |
| Fonts | `brand/fonts.ts` |
| Browser tab icon | `app/favicon.ico` |
| Link preview image | `public/github-social-preview.png`, set in `brand/config.ts` |

### Name and addresses

Change every value in `brand/config.ts`. **Replace `trustedOrigins`.** It lists the original author's domains, and sign-in trusts every address in it. Use `[]` if you have one address, because `BETTER_AUTH_URL` is always trusted.

### Logo

Put your files in `public`, for example `logo-light.svg` and `logo-dark.svg`, and replace the contents of `brand/logo.tsx`:

```tsx
import Image from "next/image";

/** The logo in the header of every page outside the editor */
export function BrandLogo() {
  return (
    <>
      <Image
        alt="Your company"
        className="h-8 w-auto dark:hidden"
        height={40}
        src="/logo-light.svg"
        width={160}
      />
      <Image
        alt="Your company"
        className="hidden h-8 w-auto dark:block"
        height={40}
        src="/logo-dark.svg"
        width={160}
      />
    </>
  );
}

/** The small square icon of the AI Gateway plugin */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
      <title>AI Gateway</title>
      <path d="M12 2 22 20H2Z" fill="currentColor" />
    </svg>
  );
}
```

Set `width` and `height` to your logo's own proportions. The header is 64 pixels high.

### Colors

`brand/theme.css` has two lists of the same names: `:root` for light mode and `.dark` for dark mode. Change the values and keep the names. These matter most:

| Name | Used for |
| --- | --- |
| `--primary`, `--ring`, `--link` | Buttons, focus outlines, links |
| `--primary-foreground` | Text on `--primary` |
| `--background`, `--card`, `--popover` | Page, panels, menus |
| `--sidebar` | The canvas behind a workflow |
| `--wire` | Lines between steps |
| `--accent` | Hovered and selected rows |

The names are the standard shadcn/ui ones, so a theme from an editor such as [tweakcn](https://tweakcn.com) fits. Copy only its `:root` and `.dark` values, and keep `--warning`, `--link`, `--wire`, `--selection`, `--shadow-overlay` and `--shadow-dialog`, which are specific to this app. Corners are set in `@theme` at the top.

### Fonts

Pick other [Google fonts](https://fonts.google.com) in `brand/fonts.ts` and keep the three `variable` names. Headings are condensed and uppercase. To change that, edit `@utility display` in `app/globals.css`.

### What the brand folder doesn't cover

- **`docs/one-pager.html`**, the public page at `/about`. It has its own logo, colors and link preview addresses. Edit it, or delete `app/about`.
- **`components/diagrams/built-in/`**, the charts in the Docs tab. They describe the original author's setup. To change one, open **Diagrams** in the app, edit a copy, download its JSON and replace the file.
- **`components/docs/pages/`**, the other pages of the Docs tab. Change them when your team works differently.
- **`public/koma.png`, `public/komaflow.png`, `public/komaflow-dark.png`, `public/social-01-cover.png`**. Delete them once `/about` no longer uses them.
- **`package.json`** (`name`), and the clone address in `README.md`.

Check the result with `pnpm dev`, in light and dark mode. [Quick start](../../README.md#quick-start) explains how to run it locally.

## 3. Create the Vercel project

Vercel only deploys a private repository when the author of the latest commit [is a member of the Vercel team](https://vercel.com/docs/git#using-pro-and-enterprise-teams). Push your design changes to `main` first, so that the latest commit is yours.

1. **Import the repository** as a new project in your Vercel team. Keep the detected Next.js settings. The first deployment fails or is incomplete, because there is no database yet.
2. **Settings, Build and Deployment:** set the Node.js version to **22.x**, the version this project uses. New projects get a later one.
3. **Environment Variables:** select **Enable access to System Environment Variables**. Without it, workflow runs fail and the database tables are not created.
4. **Settings, Deployment Protection:** use **Standard Protection**. With **All Deployments**, webhooks from Jira and other services are blocked, and so are people without a Vercel account.
5. **Storage:** create a **Neon** Postgres database and connect it to **Production only**. This sets `DATABASE_URL`. By default it is connected to previews too, and then every preview works on your live data. With another provider, add `DATABASE_URL` yourself.
6. **Domain:** add yours under **Domains**, or use the project's `*.vercel.app` address.
7. **Environment Variables:** add the ones below, for Production only.
8. **Redeploy** to Production. The build log should say `Migrations completed successfully`.

### Environment variables

| Variable | Required | Value |
| --- | :---: | --- |
| `DATABASE_URL` | Yes | Set by Neon in step 5 |
| `BETTER_AUTH_URL` | Yes | The address people use, such as `https://workflows.example.com`, without a slash at the end |
| `NEXT_PUBLIC_APP_URL` | Yes | The same address. Used in invite links and link previews |
| `BETTER_AUTH_SECRET` | Yes | `openssl rand -base64 32` |
| `INTEGRATION_ENCRYPTION_KEY` | Yes | `openssl rand -hex 32`. Must be exactly 64 characters |
| `AI_GATEWAY_API_KEY` | | Turns on the AI prompt box. See [step 5](#5-turn-on-the-ai-and-agent-features) |
| `NEXT_PUBLIC_AUTH_PROVIDERS` and the provider's keys | | Sign-in with GitHub, Google or Vercel. See [below](#sign-in-with-github-google-or-vercel) |

- **Generate new secrets.** Don't reuse any from the original installation.
- **Back up `INTEGRATION_ENCRYPTION_KEY`** in your password manager. It encrypts all saved connections. If it is lost or changed, they have to be entered again.
- **Redeploy after every change.** Values that start with `NEXT_PUBLIC_` are fixed when the app is built.

### Sign-in with GitHub, Google or Vercel

Email and password works without setup, but there is no password reset and addresses are not verified. For a company, a provider is the better choice. For GitHub:

1. Create an OAuth app in your organization's developer settings, with the callback address `https://YOUR-ADDRESS/api/auth/callback/github`.
2. Add the variables and redeploy:

```bash
NEXT_PUBLIC_AUTH_PROVIDERS=email,github
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
NEXT_PUBLIC_GITHUB_CLIENT_ID=   # same value as GITHUB_CLIENT_ID
```

Google works the same way with `GOOGLE_` and `/api/auth/callback/google`. Vercel uses `VERCEL_` and `/api/auth/callback/vercel`. Leaving `email` out hides the email form, but the server still accepts email sign-in.

## 4. First sign-in

1. **Sign up as soon as the deployment is ready.** The first account needs no invite, so whoever gets there first has it.
2. **Create a group** for your company. Until you do, the start page says **Read only**.
3. **Copy the group's invite link** and send it to your colleagues. Nobody can register without one.

The first account has no special rights beyond that. Rights come from groups, so give a second person the owner role as well.

## 5. Turn on the AI and agent features

Keys are used in two places, and one never replaces the other:

| Used by | Where the key goes | Who can use it |
| --- | --- | --- |
| The AI prompt box that builds workflows | `AI_GATEWAY_API_KEY` on Vercel | Everyone who can sign in |
| AI and Coding Agents steps in workflows | An **AI Gateway** connection in the app | People with access to that connection |

1. In your Vercel team, open **AI Gateway**, buy credits and create an API key. The free credit only covers some models. Set a [budget](https://vercel.com/docs/ai-gateway/observability-and-spend/budgets) on the key.
2. In the app, open **Connections**, add **AI Gateway** and set **Belongs to** to your group.
3. For the coding agents, also fill in these fields:

| Field | Where to find it |
| --- | --- |
| Vercel Access Token | [Account settings, Tokens](https://vercel.com/account/tokens). Limit it to your team, and note when it expires |
| Vercel Team ID | Team settings, starts with `team_` |
| Vercel Project ID | Project settings, starts with `prj_`. Sandboxes and the drive are created in this project |
| Git Access Token | GitHub or Bitbucket. It needs write access to repositories and pull requests. Limit it to the repositories agents may change |

A separate, empty Vercel project for the sandboxes keeps their cost apart from the app's. Use the same one in every connection, because saved repository notes are found through it.

Create the tokens with a shared service account if you can. If they belong to a person, the agents stop when that person leaves.

## 6. Database migrations

The tables are described in `lib/db/schema.ts`, and every change to them is a file in `drizzle`.

- **Production:** each production build applies the files that have not run yet, before it builds the app. An empty database gets all of them. If one fails, the build stops and the live version stays online.
- **Previews:** never migrated. If you want working previews, connect a second database to the Preview environment and migrate it by hand.
- **By hand:** `DATABASE_URL='postgres://...' pnpm db:migrate`
- **After changing the schema:** `pnpm db:generate`, then commit the new files with your change.

Rules that prevent trouble:

- **Never run `pnpm db:push` on a shared database.** It changes tables without recording it, and the next production build fails.
- **Use a local database for development.** `vercel env pull --environment=production` writes the live database's address into a file on your computer, and then `pnpm dev` works on live data.
- **Back up first** when you merge changes from the original repository. Rolling back a deployment does not roll back the database.
- **If both sides add migrations,** their numbers can clash when you merge. Keep the original's files, delete yours and run `pnpm db:generate` again. Do this before yours has run in production.

## 7. Before you invite everyone

- [ ] `trustedOrigins` in `brand/config.ts` has only your domains
- [ ] You have the first account, and the group has a second owner
- [ ] `INTEGRATION_ENCRYPTION_KEY` is in your password manager
- [ ] The database is not connected to previews, and backups are on
- [ ] There is a budget on AI Gateway, and [Spend Management](https://vercel.com/docs/spend-management) is set for the team
- [ ] A test workflow with a webhook trigger runs from start to end
- [ ] `/about` shows your content, or is gone

**Known risk: the Condition step.** Its check of what people type can be bypassed, so someone who can edit a workflow could run code on the server and read its secrets. Until that is fixed, invite only people you would trust with those secrets.

## If something goes wrong

| What you see | Likely cause |
| --- | --- |
| Build fails with `DATABASE_URL is not set` | The database is not connected to Production |
| Build log says `Skipping migrations` on a production build | System environment variables are off |
| Build fails with `Migration failed: ... already exists` | Someone used `db:push` on this database |
| Vercel doesn't deploy a push | The commit's author is not in the Vercel team |
| Sign-in fails with an origin error | `BETTER_AUTH_URL` is not the address in the browser |
| Workflow runs fail right away | System environment variables are off |
| Saving a connection fails | `INTEGRATION_ENCRYPTION_KEY` is missing or not 64 characters |
| Jira can't reach the webhook | Deployment Protection is set to All Deployments, or the rule doesn't call `https://YOUR-ADDRESS/api/webhooks/jira-tickets` |
| An agent step names missing fields | The AI Gateway connection lacks the Vercel or Git fields |
