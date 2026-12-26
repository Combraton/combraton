// The change of one file in what the last answer of a chat changed, and what to say where there are
// no lines to show.
import { turnDiffSections } from "@combraton-base/client-runtime/state/thread-repositories";
import {
  CHECKPOINT_DIFF_TRUNCATED_MARKER,
  type OrchestrationGetTurnDiffResult,
} from "@combraton-base/contracts";
import type { FileDiffMetadata } from "@pierre/diffs";

import { getRenderablePatchSections, resolveFileDiffPath } from "../lib/diffRendering";

/** What is known of the change of one file. */
export interface FileChangeShown {
  /** Something that the lines alone do not say, or why there are none. */
  readonly note: string | null;
  /** The file as the app draws it, or `null` when it has no lines to show. */
  readonly file: FileDiffMetadata | null;
}

const isCutOff = (diff: OrchestrationGetTurnDiffResult): boolean =>
  [diff, ...(diff.repositories ?? [])].some((one) =>
    one.diff.endsWith(CHECKPOINT_DIFF_TRUNCATED_MARKER),
  );

const notes: Partial<Record<FileDiffMetadata["type"], string>> = {
  new: "This file is new.",
  deleted: "This file was deleted.",
};

/** The change of the file at `path`, as the list of the files names it. */
export function changeOfFile(diff: OrchestrationGetTurnDiffResult, path: string): FileChangeShown {
  const drawn = getRenderablePatchSections(turnDiffSections(diff, ""), "combraton-turn");
  const files = drawn?.kind === "files" ? drawn.files : [];
  const file = files.find((one) => resolveFileDiffPath(one) === path);
  const cut = isCutOff(diff);
  if (file === undefined) {
    const why = "This change is too large to show here.";
    return { note: cut ? why : "The change of this file could not be found.", file: null };
  }
  const isMoved = file.prevName !== undefined && file.prevName !== file.name;
  const what = isMoved ? `Its name was ${file.prevName}.` : (notes[file.type] ?? null);
  if (file.hunks.length > 0) {
    // Only the last file of what was sent can end in the middle.
    const isCut = cut && file === files.at(-1);
    const end = isCut ? "This change is large, so only its beginning is shown." : null;
    return { note: [what, end].filter((one) => one !== null).join(" ") || null, file };
  }
  const none =
    file.type === "rename-pure"
      ? "Nothing in it changed."
      : "There are no lines to show, because it is empty or not text.";
  return { note: what === null ? none : `${what} ${none}`, file: null };
}
