import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ComponentType } from "react";
import { AgentPage } from "@/components/docs/pages/agent";
import { AiAppsPage } from "@/components/docs/pages/ai-apps";
import { ArchitecturePage } from "@/components/docs/pages/architecture";
import { ConnectionsPage } from "@/components/docs/pages/connections";
import { GroupsPage } from "@/components/docs/pages/groups";
import { OnboardingPage } from "@/components/docs/pages/onboarding";
import { ProjectsAndTicketsPage } from "@/components/docs/pages/projects-and-tickets";
import { TroubleshootingPage } from "@/components/docs/pages/troubleshooting";
import { WorkflowsPage } from "@/components/docs/pages/workflows";
import { DOCS_SECTIONS, type DocsSlug } from "@/components/docs/sections";

const PAGES: Record<Exclude<DocsSlug, "">, ComponentType> = {
  architecture: ArchitecturePage,
  onboarding: OnboardingPage,
  workflows: WorkflowsPage,
  "projects-and-tickets": ProjectsAndTicketsPage,
  agent: AgentPage,
  "ai-apps": AiAppsPage,
  groups: GroupsPage,
  connections: ConnectionsPage,
  troubleshooting: TroubleshootingPage,
};

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(PAGES).map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/docs/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const section = DOCS_SECTIONS.find((item) => item.slug === slug);
  return section
    ? { title: `${section.title} - Docs`, description: section.description }
    : {};
}

export default async function Page({ params }: PageProps<"/docs/[slug]">) {
  const { slug } = await params;
  if (!Object.hasOwn(PAGES, slug)) {
    notFound();
  }
  const Content = PAGES[slug as keyof typeof PAGES];
  return <Content />;
}
