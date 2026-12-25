import type { FileChange } from "@combraton/drawing/views";

/** How many files changed, and how many lines came and went in those that are text. */
export function countLines(files: readonly FileChange[]) {
  const count = { files: files.length, added: 0, removed: 0 };
  for (const { patch } of files) {
    // The head of a file has lines with the same signs, before its first part.
    let isInPart = false;
    for (const line of patch?.split("\n") ?? []) {
      if (line.startsWith("@@")) isInPart = true;
      else if (line.startsWith("diff ")) isInPart = false;
      else if (isInPart && line.startsWith("+")) count.added += 1;
      else if (isInPart && line.startsWith("-")) count.removed += 1;
    }
  }
  return count;
}
