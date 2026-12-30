import {
  ExternalLink,
  FolderOpen,
  KeyRound,
  MessageSquare,
  SquarePen,
  Ticket,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { brand } from "@/brand/config";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/utils";
import { backend, type Setup } from "./backend";
import { chat, useChat } from "./chat-store";
import { ChatView } from "./chat-view";
import { FolderScreen, KeyScreen, TrustScreen } from "./setup-screens";
import { TicketsView } from "./tickets-view";

type View = "chat" | "tickets";

function RemoveKeyButton({ onRemove }: { onRemove: () => void }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="ghost">
          <KeyRound />
          Remove key
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove your API key?</AlertDialogTitle>
          <AlertDialogDescription>
            It is deleted from the Keychain of this Mac, and this chat ends. You
            can paste a key again later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onRemove}>Remove key</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Header({
  setup,
  view,
  onViewChange,
  onChooseFolder,
  onRemoveKey,
}: {
  setup: Setup;
  view: View;
  onViewChange: (view: View) => void;
  onChooseFolder: () => void;
  onRemoveKey: () => void;
}) {
  const { messages } = useChat();
  const isChat = view === "chat";
  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
      <nav className="mr-auto flex gap-1">
        <Button
          aria-current={isChat ? "page" : undefined}
          onClick={() => onViewChange("chat")}
          size="sm"
          variant={isChat ? "secondary" : "ghost"}
        >
          <MessageSquare />
          Chat
        </Button>
        <Button
          aria-current={isChat ? undefined : "page"}
          onClick={() => onViewChange("tickets")}
          size="sm"
          variant={isChat ? "ghost" : "secondary"}
        >
          <Ticket />
          Tickets
        </Button>
      </nav>
      {isChat && setup.folder && (
        <Button
          className="max-w-full"
          onClick={onChooseFolder}
          size="sm"
          title={`${setup.folder.path}. Click to open another folder`}
          variant="outline"
        >
          <FolderOpen />
          <span className="truncate">{setup.folder.name}</span>
        </Button>
      )}
      {isChat && messages.length > 0 && (
        <Button onClick={chat.reset} size="sm" variant="ghost">
          <SquarePen />
          New chat
        </Button>
      )}
      {isChat && setup.hasKey && <RemoveKeyButton onRemove={onRemoveKey} />}
      <Button
        onClick={() => backend.openPage(brand.url)}
        size="sm"
        title="Opens in your browser"
        variant="ghost"
      >
        <ExternalLink />
        Workflow builder
      </Button>
    </header>
  );
}

export function App() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("chat");

  const run = useCallback(async (action: () => Promise<Setup>) => {
    try {
      setSetup(await action());
      setError("");
    } catch (reason) {
      setError(getErrorMessage(reason));
    }
  }, []);

  useEffect(() => {
    run(backend.getSetup);
  }, [run]);

  const chooseFolder = () =>
    run(async () => {
      const next = await backend.chooseFolder();
      if (next.folder?.path !== setup?.folder?.path) {
        chat.reset();
      }
      return next;
    });
  const removeKey = () =>
    run(() => {
      chat.reset();
      return backend.removeKey();
    });

  const getScreen = ({ folder, hasKey }: Setup) => {
    if (!hasKey) {
      return <KeyScreen onSave={(key) => run(() => backend.saveKey(key))} />;
    }
    if (!folder) {
      return <FolderScreen onChoose={chooseFolder} />;
    }
    if (!folder.isTrusted) {
      return (
        <TrustScreen
          folder={folder}
          onChoose={chooseFolder}
          onTrust={() => run(backend.trustFolder)}
        />
      );
    }
    return <ChatView onChangeKey={removeKey} />;
  };

  return (
    <div className="flex h-dvh flex-col">
      {setup && (
        <Header
          onChooseFolder={chooseFolder}
          onRemoveKey={removeKey}
          onViewChange={setView}
          setup={setup}
          view={view}
        />
      )}
      {error && (
        <p className="border-b p-4 text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
      {setup && (
        // Stays there, so that a message being written is kept
        <div className={view === "chat" ? "contents" : "hidden"}>
          {getScreen(setup)}
        </div>
      )}
      {setup && view === "tickets" && <TicketsView />}
    </div>
  );
}
