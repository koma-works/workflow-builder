import type { Metadata } from "next";
import { DiagramPage } from "@/components/diagrams/diagram-page";

export const metadata: Metadata = { title: "Diagram" };

export default async function Page({
  params,
}: PageProps<"/diagrams/[diagramId]">) {
  const { diagramId } = await params;
  return <DiagramPage diagramId={diagramId} key={diagramId} />;
}
