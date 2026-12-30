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
import { api, type SavedWorkflow } from "@/lib/api-client";
import { useSession } from "@/lib/auth-client";
import {
  buildPayload,
  getInitialValues,
  getWebhookFields,
  type LaunchValues,
} from "@/lib/ticket-launch";
import { getErrorMessage } from "@/lib/utils";
import {
  getArchitectureExample,
  hasAllConnections,
} from "@/lib/workflow-examples";

/** Asks for a repository and starts the workflow that draws it */
export function DrawDialog({
  workflow,
  onClose,
  onStarted,
}: {
  /** null when the group has none yet, undefined while that is not known */
  workflow: SavedWorkflow | null | undefined;
  onClose: () => void;
  onStarted: () => Promise<void>;
}) {
  const router = useRouter();
  const { data: session } = useSession();
  const canAddWorkflows = useCanAddWorkflows();
  const [url, setUrl] = useState("");
  const [branch, setBranch] = useState("");
  const [isStarting, setIsStarting] = useState(false);

  const start = async ({ id, nodes }: SavedWorkflow) => {
    const fields = getWebhookFields(nodes);
    const values: LaunchValues = {
      repository_url: url.trim(),
      base_branch: branch.trim(),
      repositories: [],
    };
    await api.workflow.execute(
      id,
      buildPayload(fields, getInitialValues(fields, values), values)
    );
    toast.success("Started. The diagram is added here when it is done.");
    await onStarted();
    onClose();
  };

  const addWorkflow = async () => {
    const example = getArchitectureExample(
      await api.integration.getAll(),
      session?.activeGroupId
    );
    const added = await api.workflow.create(example);
    if (hasAllConnections(example)) {
      await start(added);
    } else {
      toast.success(
        `Added ${added.name}. Choose the connection of its DrawArchitecture step, then draw the repository again.`
      );
      router.push(`/workflows/${added.id}`);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsStarting(true);
    try {
      await (workflow ? start(workflow) : addWorkflow());
    } catch (error) {
      toast.error(getErrorMessage(error));
      setIsStarting(false);
    }
  };

  const renderForm = () => {
    if (workflow === null && !canAddWorkflows) {
      return (
        <p className="text-sm">
          Your group has no workflow for this yet. Ask its owner to draw the
          first one, which adds the workflow.
        </p>
      );
    }
    return (
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="space-y-2">
          <Label htmlFor="draw-url">Repository URL</Label>
          <Input
            autoFocus
            id="draw-url"
            onChange={(event) => setUrl(event.target.value)}
            pattern="\s*https://(github\.com|bitbucket\.org)/[\w.\-]+/[\w.\-]+/?\s*"
            placeholder="https://github.com/owner/repo"
            required
            title="A GitHub or Bitbucket Cloud address, such as https://github.com/owner/repo"
            value={url}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="draw-branch">Branch (optional)</Label>
          <Input
            id="draw-branch"
            onChange={(event) => setBranch(event.target.value)}
            placeholder="The default branch"
            value={branch}
          />
        </div>
        <DialogFooter>
          <Button disabled={isStarting || workflow === undefined} type="submit">
            {isStarting ? "Starting" : "Draw diagram"}
          </Button>
        </DialogFooter>
      </form>
    );
  };

  return (
    <Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Draw a repository</DialogTitle>
          <DialogDescription>
            An agent reads the code and draws its architecture. This can take up
            to 20 minutes and uses your group's AI Gateway connection.
            {workflow === null &&
              canAddWorkflows &&
              " The first time, this also adds the workflow Draw architecture."}
          </DialogDescription>
        </DialogHeader>
        {renderForm()}
      </DialogContent>
    </Dialog>
  );
}
