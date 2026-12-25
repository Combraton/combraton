// The message to the agent of a step, when "Redo" gives the step a new chat: what the person wrote in
// the message box of the old one, and has not sent, goes along.
import { parseScopedThreadKey } from "@combraton-base/client-runtime/environment";
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { useEffect } from "react";

import { useComposerDraftStore } from "../composerDraftStore";
import { useQuietThreadShellSelector } from "../state/entities";

/** The name under which the comments on the changes of a step wait in a message. */
export const sectionOf = (step: string): string => `changes:${step}`;

// The last chat that was seen of a step. After a reload only the comments can say which it was.
const lastChats = new Map<string, ScopedThreadRef>();

function takeAlong(now: ScopedThreadRef, step: string) {
  const store = useComposerDraftStore.getState();
  const known = `${now.environmentId} ${step}`;
  const last = lastChats.get(known);
  lastChats.set(known, now);
  const commentsIn = (chat: ScopedThreadRef) =>
    (useComposerDraftStore.getState().getComposerDraft(chat)?.reviewComments ?? []).filter(
      ({ sectionId }) => sectionId === sectionOf(step),
    );
  const others = Object.keys(store.draftsByThreadKey).flatMap((key) => {
    const chat = parseScopedThreadKey(key);
    if (chat?.environmentId !== now.environmentId || chat.threadId === now.threadId) return [];
    return chat.threadId === last?.threadId || commentsIn(chat).length > 0 ? [chat] : [];
  });
  for (const chat of others) {
    // The whole message, when nothing is written in the new one. Else only its comments.
    store.moveComposerContent(chat, now);
    for (const comment of commentsIn(chat)) {
      store.addReviewComment(now, comment, { insertAtCaret: false });
      store.removeReviewComment(chat, comment.id);
    }
  }
}

/**
 * Brings what waits for the agent of this step into the message of the chat it has now. `step` is
 * `null` where nothing may move: in a chat that belongs to no step of this run, or takes no message.
 */
export function useStepMessage(now: ScopedThreadRef, step: string | null): void {
  const { environmentId, threadId } = now;
  const isThere = useQuietThreadShellSelector(now, (shell) => shell !== null);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- the server gives the step a new chat, and no click here says when; a second run finds nothing left to move
  useEffect(() => {
    if (step !== null && isThere) takeAlong({ environmentId, threadId }, step);
  }, [environmentId, threadId, step, isThere]);
}
