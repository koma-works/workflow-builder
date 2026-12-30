"use client";

import { Bot, Copy, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useLoad } from "@/hooks/use-load";
import { api } from "@/lib/api-client";
import type { ConnectedApp } from "@/lib/connected-apps-shared";
import { getErrorMessage } from "@/lib/utils";
import { ConfirmOverlay } from "./confirm-overlay";
import { Overlay } from "./overlay";
import { useOverlay } from "./overlay-provider";

function CopyLine({ label, text }: { label: string; text: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Could not copy. Select the text instead.");
    }
  };
  return (
    <div className="space-y-1">
      <p className="text-muted-foreground text-xs">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded bg-muted px-2 py-1.5 font-mono text-xs">
          {text}
        </code>
        <Button
          aria-label={`Copy: ${label}`}
          onClick={copy}
          size="sm"
          variant="ghost"
        >
          <Copy className="size-4" />
        </Button>
      </div>
    </div>
  );
}

function AppRow({
  app,
  isDisconnecting,
  onDisconnect,
}: {
  app: ConnectedApp;
  isDisconnecting: boolean;
  onDisconnect: () => void;
}) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-md border p-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{app.name}</p>
        <p className="mt-1 text-muted-foreground text-xs">
          {app.canRun ? "Can read and start workflows" : "Can only read"}
          {app.connectedAt &&
            ` · Connected ${new Date(app.connectedAt).toLocaleDateString(
              "en-US",
              { month: "short", day: "numeric", year: "numeric" }
            )}`}
        </p>
      </div>
      <Button
        aria-label={`Disconnect ${app.name}`}
        disabled={isDisconnecting}
        onClick={onDisconnect}
        size="sm"
        variant="ghost"
      >
        {isDisconnecting ? (
          <Spinner className="size-4" />
        ) : (
          <Trash2 className="size-4 text-destructive" />
        )}
      </Button>
    </li>
  );
}

/** The AI apps, such as Claude Code, that act as this person */
export function ConnectedAppsOverlay({ overlayId }: { overlayId: string }) {
  const { push, closeAll } = useOverlay();
  const { data, error, reload } = useLoad("connected-apps", () =>
    api.connectedApp.list()
  );
  const [disconnecting, setDisconnecting] = useState<string | null>(null);

  const disconnect = async ({ id, name }: ConnectedApp) => {
    setDisconnecting(id);
    try {
      await api.connectedApp.disconnect(id);
      toast.success(`${name} is disconnected`);
      await reload();
    } catch (disconnectError) {
      toast.error(getErrorMessage(disconnectError));
    } finally {
      setDisconnecting(null);
    }
  };

  const confirmDisconnect = (app: ConnectedApp) => {
    push(ConfirmOverlay, {
      title: "Disconnect App",
      message: `${app.name} loses access at once, on every computer where you use it with this account. Runs it started go on.`,
      confirmLabel: "Disconnect",
      confirmVariant: "destructive" as const,
      destructive: true,
      onConfirm: () => disconnect(app),
    });
  };

  return (
    <Overlay
      actions={[{ label: "Done", onClick: closeAll }]}
      overlayId={overlayId}
      title="Connected Apps"
    >
      <p className="-mt-2 mb-4 text-muted-foreground text-sm">
        Use your projects, tickets and workflows from an AI app such as Claude
        Code or Cursor. It sees what you see in the group you are working in.
      </p>
      {error && <p className="text-destructive text-sm">{error}</p>}
      {!(data || error) && (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      )}
      {data && (
        <div className="space-y-6">
          {data.url ? (
            <div className="space-y-3">
              <CopyLine label="Address of the MCP server" text={data.url} />
              <CopyLine
                label="For Claude Code, run this and then use /mcp to sign in"
                text={`claude mcp add --transport http workflow-builder ${data.url}`}
              />
            </div>
          ) : (
            <p className="text-sm">
              Apps can't connect, because this server has no address with HTTPS.
            </p>
          )}
          {data.apps.length === 0 ? (
            <div className="py-4 text-center text-muted-foreground text-sm">
              <Bot className="mx-auto mb-2 size-8 opacity-50" />
              <p>No connected apps yet</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {data.apps.map((app) => (
                <AppRow
                  app={app}
                  isDisconnecting={disconnecting === app.id}
                  key={app.id}
                  onDisconnect={() => confirmDisconnect(app)}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </Overlay>
  );
}
