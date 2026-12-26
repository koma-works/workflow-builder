"use client";

import { Copy, Webhook } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const JIRA_BODY = `{
  "ticket_id": "{{issue.key}}",
  "ticket_url": "{{issue.url}}"
}`;

function CopyValue({ label, value }: { label: string; value: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Couldn't copy. Select the text instead.");
    }
  };

  return (
    <div>
      <p className="mb-1 font-medium text-sm">{label}</p>
      <div className="flex items-start gap-2 rounded-lg border bg-muted p-2">
        <pre className="min-w-0 flex-1 whitespace-pre-wrap break-all py-1 font-mono text-xs">
          {value}
        </pre>
        <Button
          aria-label={`Copy ${label}`}
          onClick={copy}
          size="icon-sm"
          variant="ghost"
        >
          <Copy />
        </Button>
      </div>
    </div>
  );
}

/** How to have Jira call the address that all groups share */
export function JiraSetupDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Webhook />
          Connect Jira
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Connect Jira</DialogTitle>
          <DialogDescription>
            Each Jira site needs one automation rule for all groups. If another
            group has added it, there is nothing to do.
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm">
          In Jira, add an automation rule that runs when a ticket is created or
          updated. Give it the action Send web request with the method POST and
          these values. Create the API key under API Keys in the user menu.
        </p>
        <CopyValue
          label="Web request URL"
          value={`${window.location.origin}/api/webhooks/jira-tickets`}
        />
        <CopyValue label="Authorization header" value="Bearer wfb_your_key" />
        <CopyValue label="Custom data" value={JIRA_BODY} />
      </DialogContent>
    </Dialog>
  );
}
