// The comment that the person writes on a line of a change: where it stands now, how it begins, and
// which lines are marked. The app's own view shows it, and its words are kept outside of that view.
import type { SelectedLineRange } from "@pierre/diffs";
import { type RefObject, useEffect, useRef, useState, useSyncExternalStore } from "react";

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
import { useTyping } from "./commentTyping";
import { useStableCallback } from "../hooks/useStableCallback";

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
  /** The step that the comments are for, with its server. */
  readonly step: string;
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

/** A comment that is begun and is not in the open field. */
export interface LeftComment {
  readonly comment: ReviewCommentContext;
  /** Whether the change shows its lines now. Then another comment has the open field. */
  readonly isShown: boolean;
}

// The comment that is in the open field, and all others in which something was written.
function useDrafts({ step, sectionId, files }: Settings) {
  const drafts = useSyncExternalStore(commentDrafts.subscribe, () => commentDrafts.of(step));
  const placed = drafts.map((begun) => {
    // It goes to the chat of now, which can be another one than when it was begun.
    const one = { ...begun, sectionId };
    return { one, place: placeOf(files, one) };
  });
  const draft = placed.findLast(({ place }) => place !== null)?.place ?? null;
  const left = placed.flatMap(({ one, place }): LeftComment[] =>
    one.id === draft?.comment.id || !commentDrafts.isWritten(one)
      ? []
      : [{ comment: place?.comment ?? one, isShown: place !== null }],
  );
  return { draft, left };
}

// The lines that the person marked. When the open comment has another place, that is marked instead.
function useMarked(draft: AnnotatableDraft | null) {
  const place = markOf(draft);
  const now = place && `${draft?.comment.id} ${JSON.stringify(place)}`;
  const [chosen, setChosen] = useState<{ readonly mark: Marked | null; readonly at: typeof now }>();
  return {
    marked: chosen && chosen.at === now ? chosen.mark : place,
    setMarked: (mark: Marked | null) => setChosen({ mark, at: now }),
    /** For when the open comment is gone. */
    leaveMark: () => setChosen({ mark: place, at: null }),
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

// Whoever was typing above the lines sees the field that the comment has on them now.
function useFieldInSight(
  isInField: boolean,
  left: readonly LeftComment[],
  typing: string | null,
  go: () => void,
) {
  const isInBox = left.some(({ comment }) => comment.id === typing);
  const wasInBox = useRef(false);
  const goNow = useStableCallback(go);
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- the lines of a comment come back with news from the server, and the field is there only after it is drawn
  useEffect(() => {
    if (wasInBox.current && isInField) goNow();
    wasInBox.current = isInBox;
  }, [isInField, isInBox, goNow]);
}

/** The comments that are begun for this step, and all that the app's own view needs to show one. */
export function useLineCommenting(settings: Settings) {
  const { step, sectionId, sectionTitle, files, keys, scale } = settings;
  const { draft, left } = useDrafts(settings);
  const { marked, setMarked, leaveMark } = useMarked(draft);
  const open = draft?.comment.id ?? null;
  const { typing, setTyping } = useTyping(keys, open);
  const isTyping = open !== null && open === typing;
  useFieldInSight(isTyping, left, typing, () => goToField(settings, markOf(draft)));
  const toLines = () => keys.current?.focus({ preventScroll: true });
  const drop = () => {
    if (open === null) return;
    commentDrafts.drop(step, open);
    leaveMark();
    toLines();
  };
  const begin = (id: string, range: SelectedLineRange) => {
    const file = files.find(({ fileKey }) => fileKey === id);
    if (!file) return;
    // Its words are not finished, and there is one field at a time.
    if (draft !== null && hasWords(draft.comment)) {
      setTyping(open);
      return goToField(settings, markOf(draft));
    }
    const { fileDiff, filePath } = file;
    const about = { id: nextFileCommentId(), sectionId, sectionTitle, filePath, text: "" };
    const comment = buildDiffReviewComment({ ...about, fileDiff, range });
    if (comment === null) return;
    if (open !== null) commentDrafts.drop(step, open);
    commentDrafts.begin(step, comment);
    setTyping(comment.id);
  };
  const commenting: LineCommenting = {
    draft,
    setDraft: (next) => (next === null ? drop() : undefined),
    texts: draftWords,
    selectedLines: marked,
    setSelectedLines: setMarked,
    begin,
    field: {
      hint,
      // Only who is typing in it goes on. A comment that comes back takes the keyboard from nobody.
      focusOnMount: isTyping,
      // Words that were typed stay in their field.
      onEscape: () => (draft !== null && hasWords(draft.comment) ? toLines() : drop()),
    },
    scale,
  };
  return { commenting, marked, setMarked, left, typing };
}
