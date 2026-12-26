import { linesChanged } from "@combraton/drawing";
import type { FileChange } from "@combraton/drawing/views";

/** How many files changed, and how many lines came and went in those that are text. */
export function countLines(files: readonly FileChange[]) {
  const count = { files: files.length, added: 0, removed: 0 };
  for (const { patch } of files) {
    const lines = patch === null ? null : linesChanged(patch);
    count.added += lines?.added ?? 0;
    count.removed += lines?.removed ?? 0;
  }
  return count;
}
