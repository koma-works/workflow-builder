"use client";

import { useSetAtom } from "jotai";
import Link from "next/link";
import { useEffect } from "react";
import { AuthDialog } from "@/components/auth/dialog";
import { KomaIcon } from "@/components/icons/koma-icon";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { UserMenu } from "@/components/workflows/user-menu";
import { useOverview } from "@/hooks/use-overview";
import { useSession } from "@/lib/auth-client";
import type { Overview } from "@/lib/overview-shared";
import { resetEditorAtom } from "@/lib/workflow-store";
import { GroupList } from "./group-list";
import { NewWorkflowButton, WorkflowList } from "./workflow-list";
import { HelpCircleIcon, Info, SquareXIcon, Variable } from "lucide-react";
import {
  getIntegration,
  getSortedIntegrationTypes,
} from "@/plugins";
import { IntegrationType } from "@/lib/types/integration";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "../ui/tabs";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "../ui/sheet";
import { Label } from "../ui/label";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { SchemaBuilder, SchemaField } from "../workflow/config/schema-builder";
import { schema } from "better-auth/client/plugins";
import { EnvSheet } from "@/lib/env-sheet";

function getRunningSummary({ workflows }: Overview): string {
  const running = workflows.filter((w) => w.activeRunCount > 0).length;
  if (running === 0) {
    return "Nothing is running";
  }
  return running === 1
    ? "1 workflow is running"
    : `${running} workflows are running`;
}

function SignedOut() {
  return (
    <div className="mx-auto max-w-md py-24">
      <h1 className="display text-4xl">Sign in to see your workflows</h1>
      <p className="mt-4 mb-8 text-muted-foreground">
        If someone invited you, open the invite link they sent to create your
        account.
      </p>
      <AuthDialog>
        <Button>Sign in</Button>
      </AuthDialog>
    </div>
  );
}

function SignedIn() {
  const { data: session } = useSession();
  // Load again when the user switches group, or a group is added or changed
  const { overview, hasError, retry } = useOverview(
    JSON.stringify([session?.activeGroupId, session?.groups])
  );

  if (!overview) {
    return (
      <div className="flex flex-col items-center gap-4 py-24">
        {hasError ? (
          <>
            <p>Your workflows couldn't be loaded.</p>
            <Button onClick={retry} variant="outline">
              Try again
            </Button>
          </>
        ) : (
          <Spinner className="size-6" />
        )}
      </div>
    );
  }

  const { workflows, groups, activeGroupId } = overview;
  const activeGroup = groups.find((group) => group.id === activeGroupId);

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-4xl">
            {activeGroup ? activeGroup.name : "Your workflows"}
          </h1>
          <p aria-live="polite" className="mt-2 text-muted-foreground">
            {hasError
              ? "Couldn't refresh. The status below may be out of date."
              : getRunningSummary(overview)}
          </p>
        </div>
        {session?.groups.find((group: any) => group.id === activeGroupId)?.role === "owner" ? <NewWorkflowButton /> : <span className="flex flex-row gap-2 items-center text-xs bg-primary px-2 py-1 rounded-2xl"><Info className="size-3" /> Read only</span>}

      </div>

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section aria-labelledby="workflows-heading">
          <h2
            className="mb-3 flex h-8 items-center font-semibold"
            id="workflows-heading"
          >
            Workflows
          </h2>
          <WorkflowList showPrivate={groups.length > 0} workflows={workflows} />
        </section>
        <GroupList activeGroupId={activeGroupId} groups={groups} />

        <section aria-labelledby="workflows-heading" className="flex flex-col col-span-full ">
          
          <div className="flex flex-nowrap gap-4 overflow-x-auto">
            {getSortedIntegrationTypes().map((plugin: IntegrationType) => (
              <div className="flex-shrink-0 " key={plugin}>
                <Card className="border shadow-none hover:shadow-md transition-shadow duration-300 bg-card hover:bg-card/80 justify-center items-center flex flex-col p-4 whitespace-nowrap ellipsis text-base bg-primary/10 text-secondary-foreground">


                      {getIntegration(plugin as IntegrationType)?.icon && (getIntegration(plugin as IntegrationType) as any)?.icon({ className: "size-6" }) as React.ReactNode}

                    </Card>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
export function OverviewPage() {
  const { data: session, isPending } = useSession();
  const resetEditor = useSetAtom(resetEditorAtom);

  // Opening a workflow from here loads its saved state, not what was left in
  // the editor
  useEffect(() => {
    resetEditor();
  }, [resetEditor]);

  return (
    // The body doesn't scroll and the root layout ignores the pointer, both
    // for the canvas, so this page has its own scroll area
    <div className="pointer-events-auto h-dvh overflow-y-auto bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link className="flex items-center gap-3 font-semibold" href="/">
            <KomaIcon className="w-24 h-16 rounded text-left" text={["Agent", "Flows"]} />            
          </Link>

          <Tabs defaultValue="workflows" className="flex flex-row gap-2" orientation="horizontal">
            <TabsList className="flex flex-row gap-2 bg-transparent border-none text-muted-foreground">  
              {["workflows", "plugins", "settings", "help"].map((tab) => (
                <TabsTrigger disabled={tab != "workflows"} key={tab} value={tab} className="bg-transparent text-muted-foreground hover:bg-primary/20 hover:text-primary-foreground text-sm font-medium px-2 py-1 rounded-lg border-none data-[state=active]:bg-transparent! data-[state=active]:text-primary-foreground capitalize">
                  <Link href={`#${tab}`}>{tab}</Link>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div className="flex flex-row gap-4 justify-center">
               


              <EnvSheet />
            <UserMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        {isPending && !session && (
          <div className="flex justify-center py-24">
            <Spinner className="size-6" />
          </div>
        )}
        {!(isPending || session) && <SignedOut />}
        {session && <SignedIn />}

      </main>
      <div className="absolute bottom-0 left-0 right-0 rounded-b-2xl flex flex-col bg-secondary/40 p-4 rounded-t-2xl h-24">
       
        <div className="flex flex-row gap-2 justify-between items-center">
           <p className="text-sm text-secondary-foreground opacity-65 text-center">© 2026. All rights reserved.</p>

          <Link hidden href="/docs" className="text-base font-medium text-secondary-foreground opacity-65 hover:text-primary">
          Documentation
          </Link>

          <div className="flex flex-row gap-2 justify-center">
          <KomaIcon className="w-10 h-10 text-secondary-foreground" text={["M", "K"]} />
         
        </div>
      </div>
      </div>  
    </div>
  );
}
