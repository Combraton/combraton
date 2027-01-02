// Which chats our own pages show at this moment. Their address names a workflow and no chat, so the app's
// messages about chats would else cover the very chat that they speak of.
import { scopedThreadKey } from "@combraton-base/client-runtime/environment";
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { useEffect } from "react";

// More than one part of a page can show the same chat: its lines, and the box below them.
const shown = new Map<string, number>();
const followers = new Set<() => void>();

function change(key: string, by: 1 | -1) {
  const count = (shown.get(key) ?? 0) + by;
  if (count > 0) shown.set(key, count);
  else shown.delete(key);
  for (const follower of followers) follower();
}

/** The chats that a page of ours shows now, and a way to hear when one comes or goes. */
export const chatsOnScreen = {
  has: (threadRef: ScopedThreadRef): boolean => shown.has(scopedThreadKey(threadRef)),
  follow: (follower: () => void): (() => void) => {
    followers.add(follower);
    return () => void followers.delete(follower);
  },
};

/** For what draws this chat, as long as it does. */
export function useChatOnScreen(threadRef: ScopedThreadRef): void {
  const key = scopedThreadKey(threadRef);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- says that the chat is on the page, to code outside of React
  useEffect(() => {
    change(key, 1);
    return () => change(key, -1);
  }, [key]);
}
