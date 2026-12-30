"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCanAddWorkflows } from "@/hooks/use-can-add-workflows";
import { useLoad } from "@/hooks/use-load";
import { api, type SavedWorkflow } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import type { Project, ProjectRepositoryInfo } from "@/lib/projects-shared";
import {
  buildPayload,
  getInitialValues,
  getLaunchValues,
  getWebhookFields,
  writesChangelog,
} from "@/lib/ticket-launch";
import { getErrorMessage } from "@/lib/utils";
import {
  getChangelogExample,
  hasAllConnections,
} from "@/lib/workflow-examples";
import { LoadState } from "./load-state";

const DEFAULT_DAYS = 30;

function getDay(daysAgo: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

/** The oldest one, so a copy never takes its place */
async function findWorkflow(): Promise<{ workflow?: SavedWorkflow }> {
  const workflows = await api.workflow.getAll();
  return {
    workflow: workflows
      .filter(
        ({ nodes, canEdit }) => canEdit !== false && writesChangelog(nodes)
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .at(0),
  };
}

/** Asks for two dates and starts the workflow that writes the changelog */
export function ChangelogDialog({
  project,
  repositories,
  onClose,
}: {
  project: Project;
  repositories: ProjectRepositoryInfo[];
  onClose: () => void;
}) {
  const router = useRouter();
  const { data: session } = useSession();
  const canAddWorkflows = useCanAddWorkflows();
  const { data, error, isLoading, reload } = useLoad("", findWorkflow);
  const [since, setSince] = useState(() => getDay(DEFAULT_DAYS));
  const [until, setUntil] = useState(() => getDay(0));
  const [version, setVersion] = useState("");
  const [isStarting, setIsStarting] = useState(false);

  // The workflow reads pull requests and commits from Bitbucket only
  const readable = repositories.filter(
    ({ provider }) => provider === "bitbucket"
  );
  const skippedCount = repositories.length - readable.length;

  const start = async ({ id, nodes }: SavedWorkflow) => {
    const fields = getWebhookFields(nodes);
    const values = getLaunchValues({
      project,
      repositories: readable,
      repository: readable[0],
      ticket: undefined,
    });
    await api.workflow.execute(id, {
      ...buildPayload(fields, getInitialValues(fields, values), values),
      since,
      until,
      version: version.trim(),
    });
    toast.success(
      "Writing the changelog. It will be in the Runs tab of the workflow.",
      {
        action: {
          label: "Open workflow",
          onClick: () => router.push(`/workflows/${id}`),
        },
      }
    );
    onClose();
  };

  const addWorkflow = async () => {
    const example = getChangelogExample(
      await api.integration.getAll(),
      session?.activeGroupId,
      project.connectionId
    );
    const added = await api.workflow.create(example);
    if (hasAllConnections(example)) {
      await start(added);
    } else {
      toast.success(
        `Added ${added.name}. Choose a connection in the steps that are marked, then write the changelog again.`
      );
      router.push(`/workflows/${added.id}`);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsStarting(true);
    try {
      await (data?.workflow ? start(data.workflow) : addWorkflow());
    } catch (startError) {
      toast.error(getErrorMessage(startError));
      setIsStarting(false);
    }
  };

  const renderContent = () => {
    if (readable.length === 0) {
      return (
        <p className="text-sm">
          Link a Bitbucket repository to this project first. The changelog is
          written from its pull requests and commits, together with the Jira
          tickets.
        </p>
      );
    }
    if (!data) {
      return <LoadState error={isLoading ? null : error} onRetry={reload} />;
    }
    if (!(data.workflow || canAddWorkflows)) {
      return (
        <p className="text-sm">
          Your group has no workflow for this yet. Ask its owner to write the
          first changelog, which adds the workflow.
        </p>
      );
    }
    return (
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="changelog-since">From</Label>
            <Input
              id="changelog-since"
              max={until}
              onChange={(event) => setSince(event.target.value)}
              required
              type="date"
              value={since}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="changelog-until">To</Label>
            <Input
              id="changelog-until"
              min={since}
              onChange={(event) => setUntil(event.target.value)}
              required
              type="date"
              value={until}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="changelog-version">Version (optional)</Label>
          <Input
            id="changelog-version"
            onChange={(event) => setVersion(event.target.value)}
            placeholder="1.4.0"
            value={version}
          />
        </div>
        {skippedCount > 0 && (
          <p className="rounded-lg border border-warning/50 px-4 py-2 text-sm">
            Repositories on GitHub are left out, because the workflow reads only
            Bitbucket.
          </p>
        )}
        <DialogFooter>
          <Button disabled={isStarting} type="submit">
            {isStarting ? "Starting" : "Write changelog"}
          </Button>
        </DialogFooter>
      </form>
    );
  };

  return (
    <Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Write a changelog</DialogTitle>
          <DialogDescription>
            From the tickets of {project.name} that were finished, the pull
            requests that were merged and the commits between two days, both
            included.
            {data &&
              !data.workflow &&
              canAddWorkflows &&
              " The first time, this also adds the workflow Write changelog."}
          </DialogDescription>
        </DialogHeader>
        {renderContent()}
      </DialogContent>
    </Dialog>
  );
}
