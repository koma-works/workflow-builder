"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "@/lib/api-client";

export default function WorkflowsPage() {
  const router = useRouter();

  useEffect(() => {
    const redirectToWorkflow = async () => {
      try {
        const workflows = await api.workflow.getAll();
        if (workflows.length > 0) {
          // Sort by updatedAt descending to get most recent
          const mostRecent = workflows.sort(
            (a, b) =>
              new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          )[0];
          router.replace(`/workflows/${mostRecent.id}`);
        } else {
          // No workflows, redirect to the overview
          router.replace("/");
        }
      } catch (error) {
        console.error("Failed to load workflows:", error);
        router.replace("/");
      }
    };

    redirectToWorkflow();
  }, [router]);

  return null;
}
