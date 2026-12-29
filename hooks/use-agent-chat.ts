"use client";

import { useState, useSyncExternalStore } from "react";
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
