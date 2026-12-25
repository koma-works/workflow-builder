"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { IntegrationIcon } from "@/components/ui/integration-icon";
import { api } from "@/lib/api-client";
import type {
  Project,
  ProjectRepositoryInfo,
  RepositoryConnection,
} from "@/lib/projects-shared";
import { getErrorMessage } from "@/lib/utils";
import { LinkRepositoryDialog } from "./link-repository-dialog";

export function RepositoryList({
  project,
  connections,
  repositories,
  onChange,
}: {
  project: Project;
  connections: RepositoryConnection[];
  repositories: ProjectRepositoryInfo[];
  onChange: () => Promise<void>;
}) {
  const [isLinking, setIsLinking] = useState(false);

  const unlink = async (repository: ProjectRepositoryInfo) => {
    try {
      await api.project.unlinkRepository(
        project.key,
        project.connectionId,
        repository.id
      );
      toast.success(`Unlinked ${repository.fullName}`);
      await onChange();
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  return (
    <section aria-labelledby="repositories-heading">
      <div className="mb-3 flex h-10 items-center justify-between">
        <h2 className="font-semibold" id="repositories-heading">
          Repositories
        </h2>
        <Button onClick={() => setIsLinking(true)} size="sm" variant="ghost">
          <Plus />
          Link
        </Button>
      </div>
      {repositories.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-muted-foreground text-sm">
          Link the Bitbucket or GitHub repositories of this project to see their
          pull requests and to start work on them.
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {repositories.map((repository) => (
            <li
              className="flex items-center gap-3 px-4 py-3"
              key={repository.id}
            >
              <IntegrationIcon
                className="size-4 shrink-0"
                integration={repository.provider}
              />
              <div className="min-w-0 flex-1">
                <a
                  className="block truncate font-medium text-sm hover:underline"
                  href={repository.url}
                  rel="noopener"
                  target="_blank"
                  title={repository.fullName}
                >
                  {repository.fullName}
                </a>
                <p className="text-muted-foreground text-xs">
                  {repository.isReadable
                    ? repository.defaultBranch
                    : "Linked with a connection you can't use"}
                </p>
              </div>
              <Button
                aria-label={`Unlink ${repository.fullName}`}
                onClick={() => unlink(repository)}
                size="icon"
                title="Unlink"
                variant="ghost"
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {isLinking && (
        <LinkRepositoryDialog
          connections={connections}
          linked={repositories}
          onClose={() => setIsLinking(false)}
          onLinked={onChange}
          project={project}
        />
      )}
    </section>
  );
}
