"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useDebounceValue } from "usehooks-ts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLoad } from "@/hooks/use-load";
import { api } from "@/lib/api-client";
import type {
  Project,
  ProjectRepositoryInfo,
  RepositoryConnection,
  RepositoryProvider,
} from "@/lib/projects-shared";
import { getErrorMessage } from "@/lib/utils";
import { LoadState } from "./load-state";

const PROVIDER_LABEL: Record<RepositoryProvider, string> = {
  bitbucket: "Bitbucket",
  github: "GitHub",
};

function RepositorySearch({
  project,
  connection,
  linked,
  onLinked,
}: {
  project: Project;
  connection: RepositoryConnection;
  linked: ProjectRepositoryInfo[];
  onLinked: (repository: ProjectRepositoryInfo) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounceValue(search.trim(), 300);
  const [linking, setLinking] = useState<string | null>(null);
  const { data, error, isLoading, reload } = useLoad(debouncedSearch, () =>
    api.project.searchRepositories(connection.id, debouncedSearch)
  );
  const linkedNames = new Set(
    linked
      .filter(({ provider }) => provider === connection.provider)
      .map(({ fullName }) => fullName)
  );

  const link = async (fullName: string) => {
    setLinking(fullName);
    try {
      const repository = await api.project.linkRepository(
        project.key,
        project.connectionId,
        { integrationId: connection.id, fullName }
      );
      await onLinked(repository);
    } catch (linkError) {
      toast.error(getErrorMessage(linkError));
    } finally {
      setLinking(null);
    }
  };

  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor="repository-search">Repository</Label>
      <Input
        id="repository-search"
        onChange={(event) => setSearch(event.target.value)}
        placeholder={
          connection.provider === "bitbucket"
            ? "Name, or workspace/name"
            : "Name, or owner/name"
        }
        type="search"
        value={search}
      />
      <div className="h-72 overflow-y-auto rounded-lg border">
        {!data || error ? (
          <LoadState error={isLoading ? null : error} onRetry={reload} />
        ) : (
          <ul aria-busy={isLoading} className="divide-y aria-busy:opacity-60">
            {data.map(({ fullName, description }) => (
              <li className="flex items-center gap-3 px-3 py-2" key={fullName}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-sm">{fullName}</p>
                  {description && (
                    <p className="truncate text-muted-foreground text-xs">
                      {description}
                    </p>
                  )}
                </div>
                <Button
                  aria-label={`Link ${fullName}`}
                  disabled={linkedNames.has(fullName) || linking !== null}
                  onClick={() => link(fullName)}
                  size="sm"
                  variant="outline"
                >
                  {linkedNames.has(fullName) ? "Linked" : "Link"}
                </Button>
              </li>
            ))}
            {data.length === 0 && (
              <li className="px-3 py-10 text-center text-muted-foreground text-sm">
                No repositories found
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

export function LinkRepositoryDialog({
  project,
  connections,
  linked,
  onClose,
  onLinked,
}: {
  project: Project;
  connections: RepositoryConnection[];
  linked: ProjectRepositoryInfo[];
  onClose: () => void;
  onLinked: (repository: ProjectRepositoryInfo) => Promise<void>;
}) {
  const [connectionId, setConnectionId] = useState(connections[0]?.id);
  const connection = connections.find(({ id }) => id === connectionId);

  const renderContent = () => {
    if (!connection) {
      return (
        <p className="py-6 text-sm">
          Add a Bitbucket or GitHub connection first, under Connections in the
          user menu.
        </p>
      );
    }
    return (
      <>
        <div className="space-y-2">
          <Label htmlFor="repository-connection">Connection</Label>
          <Select onValueChange={setConnectionId} value={connection.id}>
            <SelectTrigger className="w-full" id="repository-connection">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {connections.map(({ id, name, provider }) => (
                <SelectItem key={id} value={id}>
                  {[PROVIDER_LABEL[provider], name].filter(Boolean).join(", ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <RepositorySearch
          connection={connection}
          key={connection.id}
          linked={linked}
          onLinked={onLinked}
          project={project}
        />
      </>
    );
  };

  return (
    <Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Link repositories</DialogTitle>
          <DialogDescription>
            Choose the repositories that belong to {project.name}.
          </DialogDescription>
        </DialogHeader>
        {renderContent()}
      </DialogContent>
    </Dialog>
  );
}
