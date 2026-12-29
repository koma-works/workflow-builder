"use client";

import { ExternalLink, Play } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import { useLoad } from "@/hooks/use-load";
import { api } from "@/lib/api-client";
import { LoadState } from "./load-state";
import { PullRequestList } from "./pull-request-list";
import { RepositoryList } from "./repository-list";
import { StartWorkflowDialog } from "./start-workflow-dialog";
import { TicketList } from "./ticket-list";

export function ProjectPage({
  projectKey,
  connection,
  statuses,
  assignee,
}: {
  projectKey: string;
  connection: string;
  statuses: string[] | null;
  assignee: string | null;
}) {
  const [isStarting, setIsStarting] = useState(false);
  const isReadOnlyMember = useIsReadOnlyMember();
  const { data, error, isLoading, reload } = useLoad(
    `${connection}/${projectKey}?statuses=${statuses?.join(",")}&assignee=${assignee}`,
    () => api.project.get(projectKey, connection, statuses, assignee)
  );

  if (!data) {
    return <LoadState error={isLoading ? null : error} onRetry={reload} />;
  }

  const { project, repositories, repositoryConnections } = data;
  const repositoryKey = repositories.map(({ id }) => id).join();

  return (
    <>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="display text-4xl">{project.name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 text-muted-foreground">
            <span className="font-mono text-sm">{project.key}</span>
            {project.lead && <span>Led by {project.lead}</span>}
            <a
              className="inline-flex items-center gap-1 text-link hover:underline"
              href={project.url}
              rel="noopener"
              target="_blank"
            >
              Open in Jira
              <ExternalLink className="size-3.5" />
            </a>
          </p>
        </div>
        {!isReadOnlyMember && (
          <Button onClick={() => setIsStarting(true)}>
            <Play />
            Start workflow
          </Button>
        )}
      </div>

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Tabs className="min-w-0 gap-4" defaultValue="tickets">
          <TabsList>
            <TabsTrigger className="px-4" value="tickets">
              Tickets
            </TabsTrigger>
            <TabsTrigger className="px-4" value="pull-requests">
              Pull requests
            </TabsTrigger>
          </TabsList>
          <TabsContent value="tickets">
            <TicketList
              assignee={assignee}
              project={project}
              repositories={repositories}
              statuses={statuses}
            />
          </TabsContent>
          <TabsContent value="pull-requests">
            <PullRequestList
              key={repositoryKey}
              project={project}
              repositories={repositories}
            />
          </TabsContent>
        </Tabs>
        <RepositoryList
          connections={repositoryConnections}
          onChange={reload}
          project={project}
          repositories={repositories}
        />
      </div>
      {isStarting && (
        <StartWorkflowDialog
          onClose={() => setIsStarting(false)}
          project={project}
          repositories={repositories}
        />
      )}
    </>
  );
}
