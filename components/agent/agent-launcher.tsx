"use client";

import { useAtomValue, useSetAtom, useStore } from "jotai";
import { BotMessageSquare } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import {
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { useAgentChat } from "@/hooks/use-agent-chat";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  type AgentChat,
  isChangingCanvas,
  isWaitingForPerson,
  isWorking,
} from "@/lib/agent/agent-chat-store";
import { createCanvasEditor } from "@/lib/agent/canvas-editor";
import { useSession } from "@/lib/auth-client";
import {
  agentSheetWidthAtom,
  approvalDockHeightAtom,
  isGeneratingAtom,
  isPanelAnimatingAtom,
  rightPanelWidthAtom,
  showMinimapAtom,
} from "@/lib/workflow-store";
import { AgentChatView } from "./agent-chat-view";

const GAP = 16;
// The canvas names its library in the corner
const CANVAS_GAP = 28;
const MINIMAP_HEIGHT = 180;
const SHEET_WIDTH = "32rem";

/** Keeps the button clear of the editor's panel, minimap and approval */
function useButtonPosition(isEditor: boolean): CSSProperties {
  const panelWidth = useAtomValue(rightPanelWidthAtom);
  const isPanelAnimating = useAtomValue(isPanelAnimatingAtom);
  const dockHeight = useAtomValue(approvalDockHeightAtom);
  const showMinimap = useAtomValue(showMinimapAtom);

  if (!isEditor) {
    return { right: GAP, bottom: GAP };
  }
  // With the panel open, the approval is inside the panel
  const dockSpace = panelWidth || dockHeight === 0 ? 0 : dockHeight + 2 * GAP;
  return {
    right: `calc(${panelWidth ?? "0%"} + ${GAP}px)`,
    bottom: Math.max(CANVAS_GAP, showMinimap ? MINIMAP_HEIGHT : 0, dockSpace),
    transition: isPanelAnimating ? "right 300ms ease-out" : undefined,
  };
}

/** Lets the agent read and change what is on the canvas */
function useCanvasForAgent(chat: AgentChat, isChanging: boolean) {
  const store = useStore();
  const router = useRouter();
  const setIsGenerating = useSetAtom(isGeneratingAtom);

  useEffect(
    () => chat.connectEditor(createCanvasEditor(store, router.push)),
    [chat, store, router]
  );

  // The person can't edit the canvas while the agent writes a change to it
  useEffect(() => {
    setIsGenerating(isChanging);
    return () => setIsGenerating(false);
  }, [isChanging, setIsGenerating]);
}

function AgentSheet({ userId }: { userId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { chat, messages, status } = useAgentChat(userId);
  const isMobile = useIsMobile();
  useCanvasForAgent(chat, isChangingCanvas({ messages, status }));
  const setSheetWidth = useSetAtom(agentSheetWidthAtom);

  const pathname = usePathname();
  const position = useButtonPosition(pathname.startsWith("/workflows/"));

  // On a phone the sheet covers the page that a link in the chat opened
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new page closes it
  useEffect(() => {
    if (isMobile) {
      setIsOpen(false);
    }
  }, [pathname]);

  // The canvas makes room for the sheet
  useEffect(() => {
    setSheetWidth(isOpen && !isMobile ? SHEET_WIDTH : null);
    return () => setSheetWidth(null);
  }, [isOpen, isMobile, setSheetWidth]);

  useEffect(() => {
    const openOnShortcut = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        setIsOpen(true);
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", openOnShortcut);
    return () => window.removeEventListener("keydown", openOnShortcut);
  }, []);

  const isBusy = isWorking(status);
  const isWaiting = !isBusy && isWaitingForPerson(messages);

  const closeOnEscape = (event: KeyboardEvent) => {
    // While the agent writes, Escape stops it
    if (event.key === "Escape" && !isBusy) {
      setIsOpen(false);
    }
  };

  return (
    // Not modal, so the page can be used next to the chat
    <Sheet modal={false} onOpenChange={setIsOpen} open={isOpen}>
      <SheetTrigger asChild>
        <Button
          className="fixed z-30 h-12 rounded-full px-5 shadow-lg data-[state=open]:invisible"
          style={position}
          title="Agent (⌘K)"
        >
          {isBusy ? (
            <Spinner aria-hidden role="presentation" />
          ) : (
            <BotMessageSquare />
          )}
          Agent
          {isBusy && <span className="font-normal">is working</span>}
          {isWaiting && <span className="font-normal">waits for you</span>}
        </Button>
      </SheetTrigger>
      <SheetContent
        aria-describedby={undefined}
        className="z-40 w-full gap-0 sm:max-w-[var(--agent-sheet-width)]"
        onEscapeKeyDown={(event) => event.preventDefault()}
        // Escape on the page next to the sheet isn't meant for the sheet
        onInteractOutside={(event) => event.preventDefault()}
        onKeyDown={closeOnEscape}
        onOpenAutoFocus={(event) => {
          // On a phone this would open the keyboard over the chat
          if (!isMobile) {
            event.preventDefault();
            inputRef.current?.focus();
          }
        }}
        style={{ "--agent-sheet-width": SHEET_WIDTH } as CSSProperties}
      >
        <AgentChatView
          inputRef={inputRef}
          onTextChange={setText}
          text={text}
          userId={userId}
        />
      </SheetContent>
    </Sheet>
  );
}

/** The button that opens the agent, on every page while signed in */
export function AgentLauncher() {
  const { data: session } = useSession();
  const userId = session?.user.id;
  // That page is only for deciding about another app
  const isConnecting = usePathname().startsWith("/connect");
  return userId && !isConnecting ? (
    <AgentSheet key={userId} userId={userId} />
  ) : null;
}
