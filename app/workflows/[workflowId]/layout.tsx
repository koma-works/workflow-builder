import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { brand } from "@/brand/config";
import { db } from "@/lib/db";
import { workflows } from "@/lib/db/schema";

type WorkflowLayoutProps = {
  children: ReactNode;
  params: Promise<{ workflowId: string }>;
};

export async function generateMetadata({
  params,
}: WorkflowLayoutProps): Promise<Metadata> {
  const { workflowId } = await params;

  // Try to fetch the workflow to get its name
  let title = "Workflow";
  let isPublic = false;

  try {
    const workflow = await db.query.workflows.findFirst({
      where: eq(workflows.id, workflowId),
      columns: {
        name: true,
        visibility: true,
      },
    });

    if (workflow) {
      isPublic = workflow.visibility === "public";
      // Only expose workflow name in metadata if it's public
      // This prevents private workflow name enumeration
      if (isPublic) {
        title = workflow.name;
      }
    }
  } catch {
    // Ignore errors, use defaults
  }

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL || brand.url;
  const workflowUrl = `${baseUrl}/workflows/${workflowId}`;
  const ogImage = isPublic
    ? {
        url: `${baseUrl}/api/og/workflow/${workflowId}`,
        width: 1200,
        height: 630,
      }
    : {
        url: `${baseUrl}${brand.socialImage.path}`,
        width: brand.socialImage.width,
        height: brand.socialImage.height,
      };

  return {
    title: `${title} | ${brand.name}`,
    description: `View and explore the "${title}" workflow built with ${brand.name}.`,
    openGraph: {
      title: `${title} | ${brand.name}`,
      description: `View and explore the "${title}" workflow built with ${brand.name}.`,
      type: "website",
      url: workflowUrl,
      siteName: brand.name,
      images: [
        {
          ...ogImage,
          alt: `${title} workflow visualization`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${brand.name}`,
      description: `View and explore the "${title}" workflow built with ${brand.name}.`,
      images: [ogImage.url],
    },
  };
}

export default function WorkflowLayout({ children }: WorkflowLayoutProps) {
  return children;
}
