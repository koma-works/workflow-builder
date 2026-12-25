"use client";

import { useSetAtom } from "jotai";
import { type ReactNode, useEffect } from "react";
import { AppHeader } from "@/components/app-header";
import { AuthDialog } from "@/components/auth/dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useSession } from "@/lib/auth-client";
import { resetEditorAtom } from "@/lib/workflow-store";

/** Header, scroll area and sign-in check of the projects pages */
export function ProjectsShell({ children }: { children: ReactNode }) {
  const { data: session, isPending } = useSession();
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
      <AppHeader section="projects" />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        {isPending && !session && (
          <div className="flex justify-center py-24">
            <Spinner className="size-6" />
          </div>
        )}
        {!(isPending || session) && (
          <div className="mx-auto max-w-md py-24">
            <h1 className="display mb-8 text-4xl">
              Sign in to see your projects
            </h1>
            <AuthDialog>
              <Button>Sign in</Button>
            </AuthDialog>
          </div>
        )}
        {session && children}
      </main>
    </div>
  );
}
