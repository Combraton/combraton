// The comments on lines that the person has begun and not added yet, for each chat. They outlive the
// tab, the panel and the change itself, and the page asks before it closes while one has words.
import { oneLine } from "@combraton/drawing";
import { KeptUnsaved } from "@combraton/web";

import type { ReviewCommentContext } from "../reviewCommentContext";

type Drafts = readonly ReviewCommentContext[];

const none: Drafts = [];
const byChat = new Map<string, Drafts>();
const words = new KeptUnsaved<string>();
const listeners = new Set<() => void>();

function change(chat: string, drafts: Drafts) {
  byChat.set(chat, drafts);
  for (const listener of listeners) listener();
}

/** Which comments are begun in a chat, each with the lines that it was begun on. */
export const commentDrafts = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  of: (chat: string): Drafts => byChat.get(chat) ?? none,
  /** Begins one. Others stay as long as they have words. */
  begin: (chat: string, draft: ReviewCommentContext) =>
    change(chat, [...commentDrafts.of(chat).filter(({ id }) => words.has(id)), draft]),
  /** It was added, or thrown away. */
  drop: (chat: string, draftId: string) => {
    words.delete(draftId);
    change(
      chat,
      commentDrafts.of(chat).filter(({ id }) => id !== draftId),
    );
  },
};

const fileOf = (draftId: string) =>
  [...byChat.values()].flat().find(({ id }) => id === draftId)?.filePath;

/** The words of each comment, as the field of the app's own view wants them. */
export const draftWords = {
  get: (draftId: string): string => words.get(draftId) ?? "",
  set: (draftId: string, text: string) => {
    if (text.trim() === "") words.delete(draftId);
    else words.set(draftId, text, `Your comment on ${oneLine(fileOf(draftId) ?? "")}`);
  },
  clear: (draftId?: string) => {
    if (draftId !== undefined) words.delete(draftId);
  },
};
