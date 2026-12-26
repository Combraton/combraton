// The comments on lines that the person has begun and not added yet, for each step. They outlive the
// tab, the panel, the change itself and the chat of the step, and the page asks before it closes while
// one has words.
import { oneLine } from "@combraton/drawing";
import { KeptUnsaved } from "@combraton/web";

import type { ReviewCommentContext } from "../reviewCommentContext";

type Drafts = readonly ReviewCommentContext[];

const none: Drafts = [];
const byStep = new Map<string, Drafts>();
const words = new KeptUnsaved<string>();
// Those that had words once. An emptied one can be there to be written anew.
const written = new Set<string>();
const listeners = new Set<() => void>();

function change(step: string, drafts: Drafts) {
  byStep.set(step, drafts);
  for (const listener of listeners) listener();
}

/** Which comments are begun for a step, each with the lines that it was begun on. */
export const commentDrafts = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  of: (step: string): Drafts => byStep.get(step) ?? none,
  isWritten: ({ id }: ReviewCommentContext): boolean => written.has(id),
  /** Begins one. Others stay when something was written in them. */
  begin: (step: string, draft: ReviewCommentContext) =>
    change(step, [...commentDrafts.of(step).filter(commentDrafts.isWritten), draft]),
  /** It was added, or thrown away. */
  drop: (step: string, draftId: string) => {
    words.delete(draftId);
    written.delete(draftId);
    change(
      step,
      commentDrafts.of(step).filter(({ id }) => id !== draftId),
    );
  },
};

const fileOf = (draftId: string) =>
  [...byStep.values()].flat().find(({ id }) => id === draftId)?.filePath;

/** The words of each comment, as the field of the app's own view wants them. */
export const draftWords = {
  get: (draftId: string): string => words.get(draftId) ?? "",
  set: (draftId: string, text: string) => {
    if (text.trim() === "") return void words.delete(draftId);
    written.add(draftId);
    words.set(draftId, text, `Your comment on ${oneLine(fileOf(draftId) ?? "")}`);
  },
  clear: (draftId?: string) => {
    if (draftId !== undefined) words.delete(draftId);
  },
};
