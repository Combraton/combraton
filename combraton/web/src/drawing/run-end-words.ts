// What the end of a run says about the person's own folder, above the drawing.
import { noFileChanged } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";

import { thePath } from "../receipt/words.ts";

/** A finished run whose changes are only in its own copy: this one is offered for merging. */
export const notInFolder = "Finished. Not in your folder yet.";

/** A finished run that was never merged and cannot be any more. */
const folderGone = "Finished. You removed its folder, so it cannot be merged any more.";

/**
 * The sentence about the folder, or `null` when the run's own sentence has to do: before the end,
 * after giving up, and while the changed `files` of the run are not read yet.
 */
export function folderSentence(
  runs: readonly RunView[],
  run: RunView,
  files: readonly string[] | undefined,
): string | null {
  // A run that was given up can be merged too.
  if (run.mergedAt !== null) return "Merged into your folder.";
  if (run.state !== "done") return null;
  if (files === undefined) return null;
  if (files.length === 0) return `Finished. ${noFileChanged}`;
  // After the other path went there, this one never can.
  const taken = runs.find((one) => one.mergedAt !== null);
  if (!taken) return run.folderRemoved ? folderGone : notInFolder;
  return `You took ${thePath[taken.path]}, so this one can no longer be merged.`;
}

/** What the run said about its proof, to stand under a sentence that says "Finished" already. */
export const proofWords = (now: string): string => now.replace(/^Finished\.\s*/, "");
