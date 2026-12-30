import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Folder } from "./backend";

export function Screen({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="flex flex-1 items-center justify-center overflow-y-auto p-6">
      <div className="w-full max-w-md space-y-4 text-sm">
        <h1 className="display text-3xl text-primary">{title}</h1>
        {children}
      </div>
    </main>
  );
}

export function KeyScreen({ onSave }: { onSave: (key: string) => void }) {
  const [key, setKey] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(key);
  };
  return (
    <Screen title="Add your API key">
      <p className="text-muted-foreground">
        Claude runs on this Mac with your own Anthropic API key. You can create
        one in the Claude Console at platform.claude.com. What Claude reads and
        writes is sent to Anthropic, and its use is billed to that account.
      </p>
      <form className="space-y-3" onSubmit={submit}>
        <Label htmlFor="api-key">Anthropic API key</Label>
        <Input
          autoComplete="off"
          autoFocus
          id="api-key"
          onChange={(event) => setKey(event.target.value)}
          placeholder="sk-ant-..."
          type="password"
          value={key}
        />
        <p className="text-muted-foreground text-xs">
          The key is kept in the macOS Keychain.
        </p>
        <Button disabled={key.trim() === ""} type="submit">
          Save key
        </Button>
      </form>
    </Screen>
  );
}

export function FolderScreen({ onChoose }: { onChoose: () => void }) {
  return (
    <Screen title="Open a folder">
      <p className="text-muted-foreground">
        Claude works in the folder that you choose. It reads files there freely,
        and asks you before each edit and command.
      </p>
      <Button onClick={onChoose}>Choose folder</Button>
    </Screen>
  );
}

export function TrustScreen({
  folder,
  onTrust,
  onChoose,
}: {
  folder: Folder;
  onTrust: () => void;
  onChoose: () => void;
}) {
  return (
    <Screen title="Do you trust this folder?">
      <p className="break-all font-mono text-xs">{folder.path}</p>
      <p className="text-muted-foreground">
        Files in a project can hold text that misleads Claude, so open only
        projects whose source you trust. Claude settings, hooks and MCP servers
        of the project aren't used here.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onTrust}>Trust and open</Button>
        <Button onClick={onChoose} variant="outline">
          Choose another
        </Button>
      </div>
    </Screen>
  );
}
