"use client";

import { useSetAtom } from "jotai";
import { type ReactNode, useEffect } from "react";
import { AppHeader } from "@/components/app-header";
import { AuthDialog } from "@/components/auth/dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useSession } from "@/lib/auth-client";
import { resetEditorAtom } from "@/lib/workflow-store";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "../ui/card";

/**
 * Header and scroll area of the projects, tickets, diagrams and docs pages. Everyone can
 * read the docs, the other pages need a sign-in.
 */
export function ProjectsShell({
  section = "projects",
  children,
}: {
  section?: "projects" | "tickets" | "diagrams" | "docs";
  children: ReactNode;
}) {
  const { data: session, isPending } = useSession();
  const canView = section === "docs" || Boolean(session);
  const resetEditor = useSetAtom(resetEditorAtom);

  // Opening a workflow from here loads its saved state, not what was left in
  // the editor
  useEffect(() => {
    resetEditor();
  }, [resetEditor]);

  return (
    // The body doesn't scroll and the root layout ignores the pointer, both
    // for the canvas, so these pages have their own scroll area
    <div className="pointer-events-auto h-dvh overflow-y-auto bg-background">
      <AppHeader section={section} />
      <main className="mx-auto max-w-12xl px-4 pt-10 pb-24 sm:px-6">
        {isPending && !canView && (
          <div className="flex justify-center py-24">
            <Spinner className="size-6" />
          </div>
        )}
        {!(isPending || canView) && (
          <Card className="mx-auto max-w-md p-8">
            <CardHeader>
              <CardTitle className="text-center display text-2xl">Sign in to see your - {section}</CardTitle>
            </CardHeader>

            <CardFooter>
              <AuthDialog defaultOpen>
                <Button className="w-full">Sign in</Button>
              </AuthDialog>
            </CardFooter>
          </Card>
        )}
        {canView && children}
      </main>
    </div>
  );
}
