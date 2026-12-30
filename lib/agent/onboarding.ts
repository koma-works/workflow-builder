/**
 * Setting up a project in the chat, 1 card at a time. The cards run on the
 * page and save through the API routes of its buttons. Everything stays in
 * this app's database, and nothing is written to Jira.
 */
import { type InferUITools, tool } from "ai";
import { z } from "zod";
import type { RepositoryProvider } from "@/lib/projects-shared";

export const ONBOARDING_STAGES = [
  "Project",
  "Repository",
  "Workflows",
  "Connections",
  "Notes",
] as const;

const stage = z
  .enum(ONBOARDING_STAGES)
  .optional()
  .describe("The step of the project setup. Leave it out outside a setup");

const declined = z.object({
  status: z.literal("declined"),
  reason: z.string(),
});

export const onboardingTools = {
  ask_question: tool({
    description:
      "Ask the person 1 question with answers to tap, during a project setup. They can also type another answer or skip it. For a question without likely answers, ask in plain text instead. Never ask for a password, key, token or webhook address with it.",
    inputSchema: z.object({
      stage,
      question: z.string(),
      why: z.string().describe("What the answer changes, 1 short sentence"),
      options: z
        .array(z.string())
        .min(2)
        .max(8)
        .describe("Short answers in the person's words, without Other"),
      isMultiple: z
        .boolean()
        .default(false)
        .describe("True when more than 1 answer can apply"),
    }),
    outputSchema: z.discriminatedUnion("status", [
      z.object({
        status: z.literal("answered"),
        answers: z.array(z.string()),
      }),
      declined,
    ]),
  }),
  create_project: tool({
    description:
      "Show a card to create a project that only exists in this app, never in Jira. The person can change the name and key before they agree, so fill in what you know and leave out the rest.",
    inputSchema: z.object({
      stage,
      name: z.string().optional(),
      key: z
        .string()
        .optional()
        .describe("2 to 10 capital letters or numbers, such as APP"),
    }),
    outputSchema: z.discriminatedUnion("status", [
      z.object({
        status: z.literal("created"),
        projectKey: z.string(),
        projectName: z.string(),
      }),
      declined,
    ]),
  }),
  link_repository: tool({
    description:
      "Show a card to link 1 GitHub or Bitbucket repository to a custom project. The person can paste its link there and choose the connection, or add one. Call it again for another repository.",
    inputSchema: z.object({
      stage,
      projectKey: z.string(),
      repository: z
        .string()
        .optional()
        .describe("Link or owner/name, only when the person gave it"),
    }),
    outputSchema: z.discriminatedUnion("status", [
      z.object({
        status: z.literal("linked"),
        repository: z.string(),
        url: z.string(),
        defaultBranch: z.string().nullable(),
      }),
      declined,
    ]),
  }),
  add_connection: tool({
    description:
      "Show a card to connect a service, such as Google Chat with its webhook address. The person types the keys into a form that saves them encrypted. You never get them, only that the connection was added.",
    inputSchema: z.object({
      stage,
      service: z
        .string()
        .describe("Type of the service from get_onboarding_status"),
      reason: z
        .string()
        .describe("Which workflow or job needs it, 1 short sentence"),
    }),
    outputSchema: z.discriminatedUnion("status", [
      z.object({ status: z.literal("added"), service: z.string() }),
      declined,
    ]),
  }),
  save_project_notes: tool({
    description:
      "Show the notes about a project to the person, who can change them before they are saved. Coding agents read them when they work on the project's repositories. They replace the notes that were saved before, so include what still holds from those. The project needs a linked repository.",
    inputSchema: z.object({
      stage,
      projectKey: z.string(),
      notes: z
        .string()
        .describe(
          "Markdown. Only what the person said, under short headings. Never passwords, keys, tokens or webhook addresses"
        ),
    }),
    outputSchema: z.discriminatedUnion("status", [
      z.object({
        status: z.literal("saved"),
        file: z.string(),
        repositories: z.array(z.string()),
        notes: z.string().describe("The notes as the person left them"),
      }),
      declined,
    ]),
  }),
};

export type OnboardingToolName = keyof typeof onboardingTools;

export type OnboardingOutput<Name extends OnboardingToolName> = InferUITools<
  typeof onboardingTools
>[Name]["output"];

/** Two projects can share a repository, so the name has the project's key */
export function getNotesFile(projectKey: string): string {
  return `${projectKey.toUpperCase()}-project-notes.md`;
}

const HOSTED_REPOSITORY =
  /^(?:https?:\/\/(?:[^@/\s]+@)?|ssh:\/\/git@|git@)?(?:www\.)?(github\.com|bitbucket\.org)[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/?#]\S*)?$/i;
const REPOSITORY_NAME = /^[\w.-]+\/[\w.-]+$/;
const HOST = /^(?:www\.)?(?:github\.com|bitbucket\.org)\//i;

/** Reads a web or clone address, or owner/name. Null when it is neither */
export function parseRepository(
  text: string
): { provider?: RepositoryProvider; fullName: string } | null {
  const address = text.trim();
  const [, host, fullName] = HOSTED_REPOSITORY.exec(address) ?? [];
  if (host) {
    return {
      provider: host.toLowerCase() === "github.com" ? "github" : "bitbucket",
      fullName,
    };
  }
  return REPOSITORY_NAME.test(address) && !HOST.test(address)
    ? { fullName: address }
    : null;
}

const SECRETS = [
  /chat\.googleapis\.com\/v1\/spaces\/\S*[?&](?:key|token)=/i,
  /hooks\.slack\.com\/services\/\S+/i,
  /\b(?:gh[pousr]_|github_pat_|xox[abprs]-|sk-|sk_live_|ATATT|ATCTT|AKIA)[\w-]{12,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b[a-z][a-z0-9+]*:\/\/[^\s:/@]+:[^\s@/]+@/i,
];

/** Whether the text has a key or address that agents must not get to read */
export function hasSecret(text: string): boolean {
  return SECRETS.some((pattern) => pattern.test(text));
}
