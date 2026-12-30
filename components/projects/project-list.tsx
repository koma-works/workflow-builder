"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IntegrationsOverlay } from "@/components/overlays/integrations-overlay";
import { useOverlay } from "@/components/overlays/overlay-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIsReadOnlyMember } from "@/hooks/use-is-read-only-member";
import { useLoad } from "@/hooks/use-load";
import { api } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import { isCustomProject, type ProjectSummary } from "@/lib/projects-shared";
import { CustomProjectDialog } from "./custom-project-dialog";
import { EmptyState, LoadState, PartialFailure } from "./load-state";

function getRepositoryLabel(count: number): string {
  if (count === 0) {
    return "No repositories";
  }
  return count === 1 ? "1 repository" : `${count} repositories`;
}

function ProjectRow({ project }: { project: ProjectSummary }) {
  return (
    <li className="relative grid gap-x-6 gap-y-1 px-4 py-3 transition-colors focus-within:bg-accent hover:bg-accent sm:grid-cols-[7rem_minmax(0,1fr)_12rem_9rem] sm:items-center">
      <span className="font-mono text-muted-foreground text-sm">
        {project.key}
      </span>
      <Link
        className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        href={`/projects/${project.key}?connection=${project.connectionId}`}
      >
        {project.name}
      </Link>
      <span className="truncate text-muted-foreground text-sm">
        {isCustomProject(project) ? (
          <Badge variant="outline">Custom</Badge>
        ) : (
          project.lead
        )}
      </span>
      <span
        className={
          project.repositoryCount > 0
            ? "text-sm"
            : "text-muted-foreground text-sm"
        }
      >
        {getRepositoryLabel(project.repositoryCount)}
      </span>
    </li>
  );
}

function matches({ key, name }: ProjectSummary, search: string): boolean {
  return `${key} ${name}`.toLowerCase().includes(search.trim().toLowerCase());
}

export function ProjectList() {
  const { data: session } = useSession();
  const { open: openOverlay } = useOverlay();
  const router = useRouter();
  const isReadOnlyMember = useIsReadOnlyMember();
  const [isCreating, setIsCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [connectionId, setConnectionId] = useState<string | null>(null);
  // Load again when the user switches group
  const { data, error, isLoading, reload } = useLoad(
    session?.activeGroupId ?? "",
    api.project.getAll
  );
  useEffect(() => {
    // Open project looks the key up in Jira
    const jiraProject = projects.find((project) => !isCustomProject(project));
    if (jiraProject) {
      setConnectionId(jiraProject.connectionId);
    }
  }, [data]);
  // Projects with repositories first. The rest keeps Jira's order, by name
  const projects = (data?.projects ?? [])
    .filter((project) => matches(project, search))
    .sort(
      (a, b) => Number(b.repositoryCount > 0) - Number(a.repositoryCount > 0)
    );

  const renderContent = () => {
    if (!data || error) {
      return <LoadState error={isLoading ? null : error} onRetry={reload} />;
    }
    if (!data.hasConnection && data.projects.length === 0) {
      return (
        <EmptyState title="No Jira connection yet">
          <p className="mb-6">
            Add a Jira connection to see its projects here. For work that isn't
            in Jira, create a custom project.
          </p>
          <div className="flex justify-center gap-2">
            <Button onClick={() => openOverlay(IntegrationsOverlay)}>
              Open connections
            </Button>
            <Button onClick={reload} variant="outline">
              Check again
            </Button>
          </div>
        </EmptyState>
      );
    }
    if (projects.length === 0) {
      return (
        <EmptyState
          title={search ? "No project matches your search" : "No projects"}
        />
      );
    }
    return (
      <ul className="divide-y overflow-hidden rounded-lg border bg-card">
        {projects.map((project) => (
          <ProjectRow
            key={`${project.connectionId}/${project.key}`}
            project={project}
          />
        ))}
      </ul>
    );
  };

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-4xl">Projects</h1>
          <p className="mt-2 text-muted-foreground">
            Your Jira and custom projects, with their tickets and pull requests
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Search projects"
          className="w-full sm:w-64"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search projects"
          type="search"
          value={search}
        />
        <Link className="ml-3 bg-blue-500 text-white px-3 py-2 rounded-md" hidden={!connectionId || !search} href={`/projects/${search}?connection=${connectionId}`}>Open project</Link>
          {!isReadOnlyMember && (
            <Button onClick={() => setIsCreating(true)}>
              <Plus />
              New project
            </Button>
          )}
        </div>
      </div>
      {data?.failedConnections.map(({ name, message }) => (
        <PartialFailure key={name}>
          {name} couldn't be read: {message}
        </PartialFailure>
      ))}
      {renderContent()}
      {isCreating && (
        <CustomProjectDialog
          onClose={() => setIsCreating(false)}
          onSaved={(project) => router.push(project.url)}
        />
      )}
    </>
  );
}
