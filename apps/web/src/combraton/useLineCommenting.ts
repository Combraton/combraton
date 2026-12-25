// The comment that the person writes on a line of a change: where it stands now, how it begins, and
// which lines are marked. The app's own view shows it, and its words are kept outside of that view.
import type { SelectedLineRange } from "@pierre/diffs";
import { type RefObject, useState, useSyncExternalStore } from "react";

import type {
  AnnotatableCodeViewHandle,
  AnnotatableDraft,
  DraftTextStore,
} from "../components/diffs/AnnotatableCodeView";
import { nextFileCommentId } from "../components/files/fileCommentAnnotations";
import { resolveFileDiffPreviousPath } from "../lib/diffRendering";
import { isMacPlatform } from "../lib/utils";
import {
  buildDiffReviewComment,
  relocateDiffReviewComment,
  type ReviewCommentContext,
} from "../reviewCommentContext";
import type { ChangedFile, Marked } from "./changeLines";
import { commentDrafts, draftWords } from "./commentDrafts";

/** What the app's own view of a change needs from us, to show the comment that is begun. */
export interface LineCommenting {
  readonly draft: AnnotatableDraft | null;
  /** Called with `null` when the comment was added or thrown away. */
  readonly setDraft: (draft: AnnotatableDraft | null) => void;
  readonly texts: DraftTextStore;
  readonly selectedLines: Marked | null;
  readonly setSelectedLines: (marked: Marked | null) => void;
  readonly begin: (fileKey: string, range: SelectedLineRange) => void;
  readonly field: {
    readonly hint: string;
    readonly focusOnMount: boolean;
    readonly onEscape: () => void;
  };
  readonly scale: number;
}

/** A file of the change with the mark of its text, which is another one when the text changes. */
export interface ShownFile extends ChangedFile {
  readonly fileVersion: number;
}

interface Settings {
  /** The chat that the comments are for, with its server. */
  readonly chat: string;
  readonly sectionId: string;
  readonly sectionTitle: string;
  readonly files: readonly ShownFile[];
  readonly viewer: RefObject<AnnotatableCodeViewHandle | null>;
  /** The one place where the keys move the marked line. */
  readonly keys: RefObject<HTMLElement | null>;
  readonly scale: number;
}

const hint = `${isMacPlatform(navigator.platform) ? "⌘" : "Ctrl"} + Enter to add the comment`;

/** Where the lines of a comment are now, or `null` when the change does not have them any more. */
function placeOf(
  files: readonly ShownFile[],
  draft: ReviewCommentContext,
): AnnotatableDraft | null {
  const file = files.find(({ filePath }) => filePath === draft.filePath);
  const comment = file ? relocateDiffReviewComment(file.fileDiff, draft) : null;
  if (!file || !comment) return null;
  const { fileKey, filePath, fileVersion, fileDiff } = file;
  const previousFilePath = resolveFileDiffPreviousPath(fileDiff);
  return { fileKey, filePath, previousFilePath, fileVersion, comment };
}

/** What `placeOf` found, as the lines to mark. */
const markOf = (draft: AnnotatableDraft | null): Marked | null =>
  draft?.comment.selection ? { id: draft.fileKey, range: draft.comment.selection } : null;

const hasWords = ({ id }: ReviewCommentContext) => draftWords.get(id) !== "";

// The comment that has a place in the change, and those with words that have none.
function useDrafts(chat: string, files: readonly ShownFile[]) {
  const drafts = useSyncExternalStore(commentDrafts.subscribe, () => commentDrafts.of(chat));
  const placed = drafts.map((one) => ({ one, place: placeOf(files, one) }));
  return {
    draft: placed.findLast(({ place }) => place !== null)?.place ?? null,
    left: placed.flatMap(({ one, place }) => (place === null && hasWords(one) ? [one] : [])),
  };
}

/** Brings the open field of a comment into sight and gives it the keyboard. */
function goToField({ viewer, keys }: Settings, mark: Marked | null) {
  if (mark === null) return;
  const { end: lineNumber, endSide: side = "additions" } = mark.range;
  viewer.current?.scrollTo({ type: "line", id: mark.id, lineNumber, side, align: "nearest" });
  const field = keys.current?.parentElement?.querySelector(
    "[data-diff-comment-annotation] textarea",
  );
  if (field instanceof HTMLElement) field.focus({ preventScroll: true });
}

/** The comments that are begun in this chat, and all that the app's own view needs to show one. */
export function useLineCommenting(settings: Settings) {
  const { chat, sectionId, sectionTitle, files, keys, scale } = settings;
  const { draft, left } = useDrafts(chat, files);
  const [marked, setMarked] = useState<Marked | null>(null);
  // Only a comment that was begun here takes the focus, not one that comes back into sight.
  const [begun, setBegun] = useState<string | null>(null);
  const backToLines = () => {
    setMarked(markOf(draft));
    keys.current?.focus({ preventScroll: true });
  };
  const drop = () => {
    if (draft === null) return;
    commentDrafts.drop(chat, draft.comment.id);
    backToLines();
  };
  const begin = (id: string, range: SelectedLineRange) => {
    const file = files.find(({ fileKey }) => fileKey === id);
    if (!file) return;
    // Its words are not finished, and there is one field at a time.
    if (draft !== null && hasWords(draft.comment)) {
      setBegun(draft.comment.id);
      return goToField(settings, markOf(draft));
    }
    const { fileDiff, filePath } = file;
    const about = { id: nextFileCommentId(), sectionId, sectionTitle, filePath, text: "" };
    const comment = buildDiffReviewComment({ ...about, fileDiff, range });
    if (comment === null) return;
    setMarked({ id, range });
    setBegun(comment.id);
    commentDrafts.begin(chat, comment);
  };
  const shown = marked ?? markOf(draft);
  const commenting: LineCommenting = {
    draft,
    setDraft: (next) => (next === null ? drop() : undefined),
    texts: draftWords,
    selectedLines: shown,
    setSelectedLines: setMarked,
    begin,
    field: {
      hint,
      focusOnMount: draft !== null && draft.comment.id === begun,
      // Words that were typed stay in their field.
      onEscape: () => (draft !== null && hasWords(draft.comment) ? backToLines() : drop()),
    },
    scale,
  };
  return { commenting, marked: shown, setMarked, left };
}
