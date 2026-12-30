// What checks and reviews want changed, as the step is told it that has to mend it.
import type { Workflow } from "@combraton/drawing";

import { evenShare, keepEnd, keepStart } from "./hand-offs.ts";
import type { Complaint } from "./history.ts";
import { failedWords } from "./next-move.ts";
import { MOST_OUTPUT } from "./run-check.ts";

/** The words of our own that a check begins with. They are never cut. A review has none. */
const oursIn = ({ steps }: Workflow, { from, text }: Complaint) => {
  const step = steps.find(({ id }) => id === from);
  const words = step?.kind === "check" ? `${failedWords(step.command)}\n\n` : "";
  return { isCheck: step?.kind === "check", words: text.startsWith(words) ? words : "" };
};

/**
 * One is told whole. Several at once have together as much room as a single output of a command, or the
 * message would get too long. Of an output the end stays, because it says what went wrong.
 */
export function complaintsTold(
  workflow: Workflow,
  complaints: readonly Complaint[],
): readonly Complaint[] {
  if (complaints.length < 2) return complaints;
  const parts = complaints.map((complaint) => {
    const { isCheck, words } = oursIn(workflow, complaint);
    return { complaint, words, theirs: complaint.text.slice(words.length), isCheck };
  });
  const share = evenShare(
    parts.map(({ theirs }) => theirs.length),
    MOST_OUTPUT,
  );
  return parts.map(({ complaint, words, theirs, isCheck }) => {
    const told = isCheck ? keepEnd(theirs, share) : keepStart(theirs, share);
    return { ...complaint, text: `${words}${told}` };
  });
}
