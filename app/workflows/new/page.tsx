import type { Metadata } from "next";
import { NewWorkflow } from "@/components/workflow/new-workflow";

export const metadata: Metadata = {
  title: "New Workflow",
};

export default function NewWorkflowPage() {
  return <NewWorkflow />;
}
