// The chat itself shows whether the person's last words arrived, also after a lost answer. The server
// writes them only once, also when they are sent again.
import { useEffect } from "react";

import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { outcomeUnknown } from "../problems.ts";
import type { AskChat } from "./ask-chat.ts";
import { compareWithChat, useBox } from "./box-store.ts";

/**
 * Compares what was sent with the chat for as long as the box is open. Gives whether the chat can lack
 * something new now.
 */
export function useArrivals(workId: string, chat: AskChat | null): boolean {
  const isLost = useLost() !== null;
  const { sent, tried } = useBox(workId);
  // Also when the call ends: the chat can have the words before the page hears of it.
  useEffect(() => {
    if (sent !== null || tried !== null) compareWithChat(workId, chat);
  }, [workId, chat, sent, tried]);
  return isLost || chat?.isUpToDate === false;
}

/** Says what is known of the words whose answer was lost. `isOld` is whether the chat can lack them. */
export function UnsureNote({ isOld }: { readonly isOld: boolean }) {
  const { message } = outcomeUnknown();
  const nextAction = isOld
    ? "Send is off until the chat above is up to date. It comes back by itself."
    : "Your words are not in the chat above yet. Send them again: they arrive only once.";
  return <ProblemNote problem={{ message, nextAction }} />;
}

/** Why Send is off while the page has its connection, but the app cannot read this chat. */
export const NotReadNote = () => (
  <ProblemNote
    problem={{
      message: "The chat above cannot be read now.",
      nextAction: "Send is off until it can.",
    }}
  />
);
