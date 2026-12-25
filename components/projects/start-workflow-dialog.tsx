"use client";

import { Play } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLoad } from "@/hooks/use-load";
import { api, type SavedWorkflow } from "@/lib/api-client";
import type {
  Project,
  ProjectRepositoryInfo,
  Ticket,
  TicketRun,
} from "@/lib/projects-shared";
import {
  buildPayload,
  getInitialValues,
  getTicketValues,
  getWebhookFields,
  hasWebhookTrigger,
  isRepositoryField,
  type WebhookField,
} from "@/lib/ticket-launch";
import { getErrorMessage } from "@/lib/utils";
import { LoadState } from "./load-state";

type StartWorkflowDialogProps = {
  project: Project;
  ticket: Ticket;
  repositories: ProjectRepositoryInfo[];
  /** Set when a workflow is already running for this ticket */
  activeRun: TicketRun | undefined;
  onClose: () => void;
  onStarted: () => void;
};

async function loadWebhookWorkflows(): Promise<SavedWorkflow[]> {
  const workflows = await api.workflow.getAll();
  return workflows.filter(({ nodes }) => hasWebhookTrigger(nodes));
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: WebhookField;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = `field-${field.name}`;
  const isLong = value.includes("\n") || value.length > 80;
  const props = {
    id,
    value,
    required: isRepositoryField(field),
    placeholder: field.description,
  };
  return (
    <div className="space-y-2">
      <Label className="font-mono" htmlFor={id}>
        {field.name}
      </Label>
      {isLong ? (
        <Textarea
          {...props}
          className="max-h-40"
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input {...props} onChange={(event) => onChange(event.target.value)} />
      )}
    </div>
  );
}

function StartWorkflowForm({
  workflows,
  project,
  ticket,
  repositories,
  activeRun,
  onClose,
  onStarted,
}: StartWorkflowDialogProps & { workflows: SavedWorkflow[] }) {
  const [workflow, setWorkflow] = useState(workflows[0]);
  const [repository, setRepository] = useState<
    ProjectRepositoryInfo | undefined
  >(repositories[0]);
  // What the user typed. Everything else follows the ticket and repository
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [isStarting, setIsStarting] = useState(false);

  const fields = getWebhookFields(workflow.nodes);
  const ticketValues = getTicketValues(ticket, project.key, repository);
  const values = { ...getInitialValues(fields, ticketValues), ...edits };

  const start = async (event: FormEvent) => {
    event.preventDefault();
    setIsStarting(true);
    try {
      await api.workflow.execute(
        workflow.id,
        buildPayload(fields, values, ticketValues)
      );
      toast.success(`Started ${workflow.name} for ${ticket.key}`);
      onStarted();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error));
      setIsStarting(false);
    }
  };

  return (
    <form className="min-w-0 space-y-4" onSubmit={start}>
      {activeRun && (
        <p className="rounded-lg border border-warning/50 px-4 py-2 text-sm">
          {activeRun.workflowName} is already running for this ticket.
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="workflow">Workflow</Label>
        <Select
          onValueChange={(id) => {
            setWorkflow(workflows.find((item) => item.id === id) ?? workflow);
            setEdits({});
          }}
          value={workflow.id}
        >
          <SelectTrigger className="w-full" id="workflow">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {workflows.map(({ id, name }) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {repositories.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="repository">Repository</Label>
          <Select
            onValueChange={(id) => {
              setRepository(repositories.find((item) => item.id === id));
              setEdits({});
            }}
            value={repository?.id}
          >
            <SelectTrigger className="w-full" id="repository">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {repositories.map(({ id, fullName }) => (
                <SelectItem key={id} value={id}>
                  {fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {fields.length > 0 ? (
        <fieldset className="space-y-4 border-t pt-4">
          <legend className="sr-only">Webhook request</legend>
          {fields.map((field) => (
            <FieldInput
              field={field}
              key={`${workflow.id}/${field.name}`}
              onChange={(value) =>
                setEdits((current) => ({ ...current, [field.name]: value }))
              }
              value={values[field.name]}
            />
          ))}
        </fieldset>
      ) : (
        <p className="text-muted-foreground text-sm">
          This workflow has no request schema. It receives{" "}
          <span className="font-mono">
            {Object.keys(ticketValues).join(", ")}
          </span>
          .
        </p>
      )}
      <DialogFooter>
        <Button onClick={onClose} type="button" variant="outline">
          Cancel
        </Button>
        <Button disabled={isStarting} type="submit">
          <Play />
          {isStarting ? "Starting" : "Start workflow"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function StartWorkflowDialog(props: StartWorkflowDialogProps) {
  const { ticket, onClose } = props;
  const { data, error, isLoading, reload } = useLoad("", loadWebhookWorkflows);

  const renderContent = () => {
    if (!data) {
      return <LoadState error={isLoading ? null : error} onRetry={reload} />;
    }
    if (data.length === 0) {
      return (
        <p className="py-6 text-sm">
          None of your workflows has a webhook trigger. Open a workflow, select
          its trigger and set the type to Webhook.
        </p>
      );
    }
    return <StartWorkflowForm {...props} workflows={data} />;
  };

  return (
    <Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Start a workflow for {ticket.key}</DialogTitle>
          <DialogDescription>{ticket.summary}</DialogDescription>
        </DialogHeader>
        {renderContent()}
      </DialogContent>
    </Dialog>
  );
}
