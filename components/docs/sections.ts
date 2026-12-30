import {
  BotMessageSquare,
  FolderGit2,
  LifeBuoy,
  MonitorSmartphone,
  Network,
  Plug,
  Rocket,
  Ticket,
  Users,
  Workflow,
} from "lucide-react";

/** The pages of the docs, in the order of the menu. Slug "" is /docs itself. */
export const DOCS_SECTIONS = [
  {
    slug: "",
    icon: Rocket,
    title: "Start here",
    description: "What this app does, where things are, and your first steps.",
  },
  {
    slug: "architecture",
    icon: Network,
    title: "Architecture",
    description:
      "How a Jira ticket becomes a tested pull request, and which service does what.",
  },
  {
    slug: "onboarding",
    icon: FolderGit2,
    title: "Project onboarding",
    description: "From the first connection until agents work on a project.",
  },
  {
    slug: "workflows",
    icon: Workflow,
    title: "Workflows",
    description:
      "Triggers, steps, using data from earlier steps, approvals and runs.",
  },
  {
    slug: "projects-and-tickets",
    icon: Ticket,
    title: "Projects and tickets",
    description:
      "Link repositories, track Jira tickets, validate them and start work.",
  },
  {
    slug: "agent",
    icon: BotMessageSquare,
    title: "Agent",
    description: "What you can ask the agent, and what it may do on its own.",
  },
  {
    slug: "ai-apps",
    icon: MonitorSmartphone,
    title: "AI apps",
    description:
      "Use projects, tickets and workflows from Claude Code, Cursor and others.",
  },
  {
    slug: "groups",
    icon: Users,
    title: "Groups and roles",
    description: "Who can see, change and run what, and how to invite people.",
  },
  {
    slug: "connections",
    icon: Plug,
    title: "Connections",
    description:
      "The services that steps can use, and the API keys that start workflows.",
  },
  {
    slug: "troubleshooting",
    icon: LifeBuoy,
    title: "Common problems",
    description: "What to check when something doesn't work as expected.",
  },
] as const;

export type DocsSlug = (typeof DOCS_SECTIONS)[number]["slug"];

export function getDocsHref(slug: DocsSlug): string {
  return slug ? `/docs/${slug}` : "/docs";
}
