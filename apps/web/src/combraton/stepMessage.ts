// The message to the agent of a step, when "Redo" gives the step a new chat: what the person wrote in
// the message box of the old one, and has not sent, goes along.
import { parseScopedThreadKey } from "@combraton-base/client-runtime/environment";
import type { ScopedThreadRef } from "@combraton-base/contracts";
import { clampReviewCommentSectionId } from "@combraton-base/shared/reviewCommentFormat";
import { useEffect } from "react";

import { useComposerDraftStore } from "../composerDraftStore";
import type { ReviewCommentContext } from "../reviewCommentContext";
import { useQuietThreadShellSelector } from "../state/entities";

/**
 * The name under which the comments on the changes of a step wait in the message of one of its chats.
 * A copy in another chat keeps the name, so it says there that it was not added in that chat.
 */
export const sectionOf = (step: string, chatId: string): string =>
  clampReviewCommentSectionId(`changes:${chatId} ${step}`);

const chatNamedBy = (sectionId: string) => /^changes:(\S+) /.exec(sectionId)?.[1] ?? "";

/** Whether a comment is on the changes of this step, in whichever chat it was added. */
export const isOfStep = ({ sectionId }: ReviewCommentContext, step: string): boolean =>
  sectionId === sectionOf(step, chatNamedBy(sectionId));

// The chats that each step was seen with since the page was loaded, the newest first.
const seenChats = new Map<string, readonly string[]>();

const commentsIn = (chat: ScopedThreadRef) =>
  useComposerDraftStore.getState().getComposerDraft(chat)?.reviewComments ?? [];

// A message moves only out of a chat that was this step's. A comment that was copied elsewhere can
// stand among words for another agent. The newest comes first, because only one whole message finds an
// empty box.
function oldChats(now: ScopedThreadRef, step: string) {
  const known = `${now.environmentId} ${step}`;
  const seen = (seenChats.get(known) ?? []).filter((id) => id !== now.threadId);
  seenChats.set(known, [now.threadId, ...seen]);
  const chats = Object.keys(useComposerDraftStore.getState().draftsByThreadKey).flatMap((key) => {
    const chat = parseScopedThreadKey(key);
    if (chat?.environmentId !== now.environmentId || chat.threadId === now.threadId) return [];
    const own = sectionOf(step, chat.threadId);
    const wasHere = commentsIn(chat).some(({ sectionId }) => sectionId === own);
    return wasHere || seen.includes(chat.threadId) ? [chat] : [];
  });
  const age = ({ threadId }: ScopedThreadRef) =>
    seen.includes(threadId) ? seen.indexOf(threadId) : seen.length;
  return chats.toSorted((one, other) => age(one) - age(other));
}

function takeAlong(now: ScopedThreadRef, step: string) {
  const store = useComposerDraftStore.getState();
  for (const chat of oldChats(now, step)) {
    // The whole message, when nothing is written in the new one. Else only its comments.
    store.moveComposerContent(chat, now);
    for (const comment of commentsIn(chat).filter((one) => isOfStep(one, step))) {
      store.addReviewComment(now, comment, { insertAtCaret: false });
      store.removeReviewComment(chat, comment.id);
    }
  }
  // They wait in this chat now. Under another name the next move would not find them.
  const sectionId = sectionOf(step, now.threadId);
  const isElsewhere = (one: ReviewCommentContext) =>
    isOfStep(one, step) && one.sectionId !== sectionId;
  const waiting = commentsIn(now);
  if (!waiting.some(isElsewhere)) return;
  store.setReviewComments(
    now,
    waiting.map((one) => (isElsewhere(one) ? { ...one, sectionId } : one)),
  );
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
