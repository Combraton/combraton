// Stands in for the chats about a whole workflow, which the app reads from its own.
import { useSyncExternalStore } from "react";

import type { AskChat, Host } from "../src/index.ts";
import { askChats } from "./ask.ts";

const chats = new Map(Object.entries(askChats));
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Something came into this chat, or `null` when it is gone. */
export function changeAskChat(chatId: string, chat: AskChat | null): void {
  if (chat === null) chats.delete(chatId);
  else chats.set(chatId, chat);
  listeners.forEach((listener) => listener());
}

/** Hands the example's chat to what draws it. */
export const FakeWorkflowChat: Host["WorkflowChat"] = ({ chatId, children }) =>
  children(useSyncExternalStore(subscribe, () => chats.get(chatId ?? "") ?? null));
