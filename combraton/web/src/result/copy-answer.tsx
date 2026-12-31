import type { RunAnswer } from "@combraton/drawing/views";

import { CopyButton } from "../parts/copy-button.tsx";
import { wholeAnswer } from "./result-words.ts";

/**
 * Copies the whole answer as the agent wrote it. `inFoot` is its look among the buttons after a run,
 * "main" where there is nothing else to do. Without it, it is a small one beside the answer.
 */
export function CopyAnswer({
  answer,
  inFoot,
}: {
  readonly answer: RunAnswer;
  readonly inFoot?: "main" | "normal";
}) {
  const of = { text: () => wholeAnswer(answer), denied: "Mark the answer and copy it." };
  return inFoot === undefined ? (
    // The word alone does not say what is copied.
    <CopyButton {...of} label="Copy the answer">
      Copy
    </CopyButton>
  ) : (
    <CopyButton {...of} look={inFoot} size="normal">
      Copy the answer
    </CopyButton>
  );
}
