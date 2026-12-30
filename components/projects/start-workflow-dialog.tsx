"use client";

import { Play } from "lucide-react";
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
import {
  isCustomProject,
  type Project,
  type ProjectRepositoryInfo,
  type Ticket,
  type TicketRun,
} from "@/lib/projects-shared";
import {
  buildPayload,
  getInitialValues,
  getLaunchValues,
  getWebhookFields,
  hasWebhookTrigger,
  isRepositoryField,
  needsJiraTicket,
  needsTicket,
  startsCodingAgent,
  usesOneRepository,
  validatesTicket,
  type WebhookField,
} from "@/lib/ticket-launch";
import { getErrorMessage } from "@/lib/utils";
import { LoadState } from "./load-state";

type StartWorkflowDialogProps = {
  project: Project;
  /** Left out to start a workflow for the whole project */
  ticket?: Ticket;
  repositories: ProjectRepositoryInfo[];
  /** Set when a workflow is already running for this ticket */
  activeRun?: TicketRun;
  /** Only offer workflows that review the ticket */
  isValidation?: boolean;
  onClose: () => void;
  onStarted?: () => void;
};

/**
 * For a ticket, the workflows made for tickets come first. To validate one,
 * only those that review tickets, and first those that do nothing more.
 */
async function loadWebhookWorkflows(
  hasTicket: boolean,
  isValidation: boolean,
  isCustom: boolean
): Promise<SavedWorkflow[]> {
  const workflows = (await api.workflow.getAll())
    .filter(
      ({ nodes, canEdit }) => canEdit !== false && hasWebhookTrigger(nodes)
    )
    // Those that likely fail for a custom ticket come last
    .sort((a, b) =>
      isCustom
        ? Number(needsJiraTicket(a.nodes)) - Number(needsJiraTicket(b.nodes))
        : 0
    );
  if (isValidation) {
    return workflows
      .filter(({ nodes }) => validatesTicket(nodes))
      .sort(
        (a, b) =>
          Number(startsCodingAgent(a.nodes)) -
          Number(startsCodingAgent(b.nodes))
      );
  }
  const others = workflows.filter(({ nodes }) => !needsTicket(nodes));
  return hasTicket
    ? [...workflows.filter(({ nodes }) => needsTicket(nodes)), ...others]
    : others;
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
  isValidation,
  onClose,
  onStarted,
}: StartWorkflowDialogProps & { workflows: SavedWorkflow[] }) {
  const router = useRouter();
  const [workflow, setWorkflow] = useState(workflows[0]);
  const [repository, setRepository] = useState<
    ProjectRepositoryInfo | undefined
  >(repositories[0]);
  // What the user typed. Everything else follows the project
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [isStarting, setIsStarting] = useState(false);

  const fields = getWebhookFields(workflow.nodes);
  const launchValues = getLaunchValues({
    project,
    repositories,
    repository,
    ticket,
  });
  const values = { ...getInitialValues(fields, launchValues), ...edits };

  const start = async (event: FormEvent) => {
    event.preventDefault();
    setIsStarting(true);
    try {
      await api.workflow.execute(
        workflow.id,
        buildPayload(fields, values, launchValues)
      );
      toast.success(
        `Started ${workflow.name} for ${ticket?.key ?? project.name}`,
        {
          action: {
            label: "Open workflow",
            onClick: () => router.push(`/workflows/${workflow.id}`),
          },
        }
      );
      onStarted?.();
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
      {ticket && isCustomProject(project) && needsJiraTicket(workflow.nodes) && (
        <p className="rounded-lg border border-warning/50 px-4 py-2 text-sm">
          This workflow has Jira steps, which fail for a custom ticket. Use a
          workflow without them, or add the field ticket_source to its trigger
          and skip them when it is custom.
        </p>
      )}
      {isValidation && startsCodingAgent(workflow.nodes) && (
        <p className="rounded-lg border border-warning/50 px-4 py-2 text-sm">
          This workflow also has a coding agent, so it can go on to change code.
        </p>
      )}
      {repositories.length > 0 && usesOneRepository(fields) && (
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
            {Object.keys(launchValues).join(", ")}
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
  const { project, ticket, isValidation = false, onClose } = props;
  const { data, error, isLoading, reload } = useLoad("", () =>
    loadWebhookWorkflows(
      ticket !== undefined,
      isValidation,
      ticket !== undefined && isCustomProject(project)
    )
  );

  const renderContent = () => {
    if (!data) {
      return <LoadState error={isLoading ? null : error} onRetry={reload} />;
    }
    if (data.length === 0 && isValidation) {
      return (
        <p className="py-6 text-sm">
          None of your workflows has both a webhook trigger and the Review
          Ticket step. Add one first, for example from the Tickets page.
        </p>
      );
    }
    if (data.length === 0) {
      return (
        <p className="py-6 text-sm">
          {ticket
            ? "None of your workflows has a webhook trigger."
            : "None of your workflows has a webhook trigger and works without a ticket."}{" "}
          Open a workflow, select its trigger and set the type to Webhook.
        </p>
      );
    }
    return <StartWorkflowForm {...props} workflows={data} />;
  };

  return (
    <Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isValidation ? "Validate" : "Start a workflow for"}{" "}
            {ticket?.key ?? project.name}
          </DialogTitle>
          <DialogDescription>
            {ticket?.summary ??
              "It receives the project key and the linked repositories."}
          </DialogDescription>
        </DialogHeader>
        {renderContent()}
      </DialogContent>
    </Dialog>
  );
}
