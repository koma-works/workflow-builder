"use client";

import { RefreshCw } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLoad } from "@/hooks/use-load";
import { isActiveRun, useReloadWhileActive } from "@/hooks/use-ticket-runs";
import { api } from "@/lib/api-client";
import type {
  Project,
  ProjectRepositoryInfo,
  RepositoryKnowledge,
  RepositoryRun,
} from "@/lib/projects-shared";
import { getRelativeTime } from "@/lib/utils/time";
import { AddedFiles } from "./added-files";
import { EmptyState, LoadState } from "./load-state";

const SHORT_COMMIT = 7;
// Vercel can return the old file for about a minute after a new one is saved
const DRIVE_LAG = 2 * 60 * 1000;

function getSource({ branch, commit, savedAt }: RepositoryKnowledge): string {
  return [
    savedAt && `Saved ${getRelativeTime(savedAt)}`,
    branch && `branch ${branch}`,
    commit && `commit ${commit.slice(0, SHORT_COMMIT)}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** The run has just saved a document, but this is not that one yet */
function isBehind(
  knowledge: RepositoryKnowledge | null | undefined,
  run: RepositoryRun | undefined
): boolean {
  if (run?.status !== "success" || !run.completedAt) {
    return false;
  }
  const isRecent = Date.now() - Date.parse(run.completedAt) < DRIVE_LAG;
  return isRecent && (knowledge?.savedAt ?? "") < run.startedAt;
}

/** What was saved about a repository when its code was last read */
export function KnowledgeSheet({
  project,
  repository,
  run,
  isStarting,
  onInitialize,
  onClose,
}: {
  project: Project;
  repository: ProjectRepositoryInfo;
  run: RepositoryRun | undefined;
  isStarting: boolean;
  /** Undefined when the user can't start reading the code */
  onInitialize: (() => void) | undefined;
  onClose: () => void;
}) {
  // A run that ends has saved a new document
  const { data, error, isLoading, reload } = useLoad(
    `${repository.id}/${run?.completedAt}`,
    async () => ({
      knowledge: await api.project.getRepositoryKnowledge(
        project.key,
        project.connectionId,
        repository.id
      ),
    })
  );
  const files = useLoad(repository.id, () =>
    api.project.getAddedFiles(project.key, project.connectionId, repository.id)
  );
  const isReading = isStarting || isActiveRun(run);
  const knowledge = data?.knowledge;
  const isWaitingForDrive = data !== null && isBehind(knowledge, run);
  useReloadWhileActive(isWaitingForDrive, isLoading, reload);

  const renderContent = () => {
    if (!data || error) {
      return <LoadState error={isLoading ? null : error} onRetry={reload} />;
    }
    if (!knowledge) {
      return (
        <EmptyState title="Nothing saved yet">
          {isReading
            ? "An agent is reading the code. What it learns is shown here when it is done."
            : "This is filled in when an agent reads the code of this repository."}
        </EmptyState>
      );
    }
    return <Markdown>{knowledge.document}</Markdown>;
  };

  return (
    <Sheet onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <SheetContent className="w-full gap-0 sm:max-w-2xl">
        <SheetHeader className="border-b p-6 pr-12">
          <SheetTitle className="break-words">{repository.fullName}</SheetTitle>
          <SheetDescription>
            {(knowledge && getSource(knowledge)) ||
              "What agents know about this repository"}
          </SheetDescription>
          {onInitialize && (
            <Button
              className="mt-2 w-fit"
              disabled={isReading}
              onClick={onInitialize}
              size="sm"
              variant="outline"
            >
              <RefreshCw />
              {isReading && "Reading the code"}
              {!isReading &&
                (knowledge ? "Read the code again" : "Read the code")}
            </Button>
          )}
          {isWaitingForDrive && (
            <output className="text-muted-foreground text-xs">
              The newest version was just saved. It can take a minute to appear.
            </output>
          )}
        </SheetHeader>
        <Tabs
          className="min-h-0 flex-1 gap-0 overflow-y-auto p-6"
          defaultValue="notes"
        >
          <TabsList className="mb-6 shrink-0">
            <TabsTrigger className="flex-none px-4" value="notes">
              Notes
            </TabsTrigger>
            <TabsTrigger className="flex-none px-4" value="files">
              Files and skills
              {files.data && files.data.length > 0 && ` (${files.data.length})`}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="notes">{renderContent()}</TabsContent>
          <TabsContent value="files">
            <AddedFiles
              files={files}
              project={project}
              repository={repository}
            />
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
