"use client";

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
import { api } from "@/lib/api-client";
import {
  CUSTOM_TICKET_STATUSES,
  type CustomTicketInput,
  isCustomTicketStatus,
  type Project,
  type Ticket,
} from "@/lib/projects-shared";
import { getErrorMessage } from "@/lib/utils";

/** Adds a ticket to a custom project, or edits one */
export function CustomTicketDialog({
  project,
  existing,
  onClose,
  onSaved,
}: {
  project: Project;
  /** Left out to add a ticket */
  existing?: { id: string; ticket: Ticket };
  onClose: () => void;
  onSaved: (ticketKey: string) => void;
}) {
  const ticket = existing?.ticket;
  const [initial] = useState<CustomTicketInput>({
    title: ticket?.summary ?? "",
    description: ticket?.description ?? "",
    status: isCustomTicketStatus(ticket?.status) ? ticket.status : "To Do",
  });
  const [values, setValues] = useState(initial);
  const [isSaving, setIsSaving] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      if (existing) {
        // Only what was changed here, because a workflow can set the status
        // while the dialog is open
        await api.ticket.update(existing.id, {
          ...(values.title !== initial.title && { title: values.title }),
          ...(values.description !== initial.description && {
            description: values.description,
          }),
          ...(values.status !== initial.status && { status: values.status }),
        });
        onSaved(existing.ticket.key);
      } else {
        onSaved((await api.project.createTicket(project.key, values)).key);
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
      setIsSaving(false);
    }
  };

  return (
    <Dialog onOpenChange={(isOpen) => !isOpen && onClose()} open>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {ticket ? `Edit ${ticket.key}` : "New ticket"}
          </DialogTitle>
          <DialogDescription>
            In {project.name}. Workflows and agents get the title and the
            description.
          </DialogDescription>
        </DialogHeader>
        <form className="min-w-0 space-y-4" onSubmit={save}>
          <div className="space-y-2">
            <Label htmlFor="ticket-title">Title</Label>
            <Input
              id="ticket-title"
              maxLength={255}
              onChange={(event) =>
                setValues({ ...values, title: event.target.value })
              }
              required
              value={values.title}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ticket-description">Description</Label>
            <Textarea
              className="max-h-80 min-h-40"
              id="ticket-description"
              onChange={(event) =>
                setValues({ ...values, description: event.target.value })
              }
              value={values.description}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ticket-status">Status</Label>
            <Select
              onValueChange={(status) =>
                isCustomTicketStatus(status) && setValues({ ...values, status })
              }
              value={values.status}
            >
              <SelectTrigger className="w-full" id="ticket-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CUSTOM_TICKET_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={isSaving} type="submit">
              {ticket ? "Save" : "Create ticket"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
