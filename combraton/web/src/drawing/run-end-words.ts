// What the end of a run says about the person's own folder, above the drawing.
import { noFileChanged } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";

import { thePath } from "../receipt/words.ts";

/** A finished run whose changes are only in its own copy: this one is offered for merging. */
export const notInFolder = "Finished. Not in your folder yet.";

const nothingChanged = `Finished. ${noFileChanged}`;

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
  if (files.length === 0) return nothingChanged;
  // After the other path went there, this one never can.
  const taken = runs.find((one) => one.mergedAt !== null);
  if (!taken) return run.folderRemoved ? folderGone : notInFolder;
  return `You took ${thePath[taken.path]}, so this one can no longer be merged.`;
}

/** What the run said about its proof, to stand under a sentence that says "Finished" already. */
export const proofWords = (now: string): string => now.replace(/^Finished\.\s*/, "");

/**
 * The two lines of the bar at the end. A run that changed no file is not empty when an agent answered.
 * `hasAnswer` is `null` until that is known, and then only the run's own sentence stands there.
 */
export function endWords(sentence: string | null, now: string, hasAnswer: boolean | null) {
  if (sentence !== nothingChanged) {
    return { title: sentence, line: sentence === null ? "" : proofWords(now) };
  }
  if (hasAnswer === null) return { title: null, line: "" };
  if (!hasAnswer) return { title: sentence, line: proofWords(now) };
  const line = `Nothing to merge. ${proofWords(now)}`.trim();
  return { title: "Finished. You have an answer.", line };
}
