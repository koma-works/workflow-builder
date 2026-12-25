"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useLoad } from "@/hooks/use-load";
import { api } from "@/lib/api-client";
import type {
  Project,
  ProjectRepositoryInfo,
  PullRequest,
} from "@/lib/projects-shared";
import { cn } from "@/lib/utils";
import { getRelativeTime } from "@/lib/utils/time";
import { EmptyState, LoadState, PartialFailure } from "./load-state";

const STATE = {
  open: { label: "Open", dot: "bg-primary" },
  merged: { label: "Merged", dot: "bg-green-600" },
  declined: { label: "Declined", dot: "bg-muted-foreground" },
};

function PullRequestRow({ pullRequest }: { pullRequest: PullRequest }) {
  const { label, dot } = STATE[pullRequest.state];
  return (
    <li className="relative grid gap-x-6 gap-y-1 px-4 py-3 transition-colors focus-within:bg-accent hover:bg-accent sm:grid-cols-[minmax(0,1fr)_6rem_7rem] sm:items-center">
      <div className="min-w-0">
        <a
          className="block truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          href={pullRequest.url}
          rel="noopener"
          target="_blank"
        >
          {pullRequest.title}
        </a>
        <p className="truncate text-muted-foreground text-sm">
          {pullRequest.repository} #{pullRequest.id}
          {pullRequest.author && `, by ${pullRequest.author}`}
        </p>
        <p className="truncate font-mono text-muted-foreground text-xs">
          {pullRequest.sourceBranch} → {pullRequest.destinationBranch}
        </p>
      </div>
      <p className="flex items-center gap-2 text-sm">
        <span aria-hidden="true" className={cn("size-2 rounded-full", dot)} />
        {label}
      </p>
      <p
        className="text-muted-foreground text-sm"
        title={new Date(pullRequest.updatedOn).toLocaleString()}
      >
        {getRelativeTime(pullRequest.updatedOn)}
      </p>
    </li>
  );
}

export function PullRequestList({
  project,
  repositories,
}: {
  project: Project;
  repositories: ProjectRepositoryInfo[];
}) {
  const [includeClosed, setIncludeClosed] = useState(false);
  const { data, error, isLoading, reload } = useLoad(
    String(includeClosed),
    () =>
      api.project.getPullRequests(
        project.key,
        project.connectionId,
        includeClosed ? "all" : "open"
      )
  );

  if (repositories.length === 0) {
    return (
      <EmptyState title="No repositories linked">
        Link a repository to see its pull requests here.
      </EmptyState>
    );
  }

  const renderContent = () => {
    if (!data || error) {
      return <LoadState error={isLoading ? null : error} onRetry={reload} />;
    }
    if (data.pullRequests.length === 0) {
      return (
        <EmptyState
          title={includeClosed ? "No pull requests" : "No open pull requests"}
        />
      );
    }
    return (
      <ul
        aria-busy={isLoading}
        className="divide-y overflow-hidden rounded-lg border bg-card aria-busy:opacity-60"
      >
        {data.pullRequests.map((pullRequest) => (
          <PullRequestRow key={pullRequest.url} pullRequest={pullRequest} />
        ))}
      </ul>
    );
  };

  return (
    <>
      <div className="mb-3 flex h-9 items-center gap-2">
        <Checkbox
          checked={includeClosed}
          id="include-closed"
          onCheckedChange={(checked) => setIncludeClosed(checked === true)}
        />
        <Label htmlFor="include-closed">Show merged and declined</Label>
      </div>
      {data?.failedRepositories.map(({ repository, message }) => (
        <PartialFailure key={repository}>
          {repository} couldn't be read: {message}
        </PartialFailure>
      ))}
      {renderContent()}
    </>
  );
}
