"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { type AgentChat, getAgentChat } from "@/lib/agent/agent-chat-store";

/** The user's chat, and its state. Goes on while the page is closed */
export function useAgentChat(userId: string) {
  const [chat] = useState<AgentChat>(() => getAgentChat(userId));
  const state = useSyncExternalStore(
    chat.store.subscribe,
    chat.store.getSnapshot,
    chat.store.getSnapshot
  );
  return { chat, ...state };
}

/** Keeps the end of the chat in view, unless the person scrolled up to read */
export function useStickToEnd(
  scrollRef: React.RefObject<HTMLElement | null>,
  endRef: React.RefObject<HTMLElement | null>,
  content: unknown,
  status: unknown
) {
  const [isAtEnd, setIsAtEnd] = useState(true);

  useEffect(() => {
    const end = endRef.current;
    if (!end) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsAtEnd(entry.isIntersecting),
      { root: scrollRef.current, rootMargin: "0px 0px 120px 0px" }
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [scrollRef, endRef]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only content and status scroll
  useEffect(() => {
    if (isAtEnd) {
      endRef.current?.scrollIntoView({ block: "end" });
    }
  }, [content, status]);
}
