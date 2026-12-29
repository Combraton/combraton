import type { RunAnswer } from "@combraton/drawing/views";

import { CopyButton } from "../parts/copy-button.tsx";
import { wholeAnswer } from "./result-words.ts";

/** Copies the whole answer as the agent wrote it. `isMain` where there is nothing else to do. */
export function CopyAnswer({
  answer,
  isMain = false,
}: {
  readonly answer: RunAnswer;
  readonly isMain?: boolean;
}) {
  return (
    <CopyButton
      text={() => wholeAnswer(answer)}
      denied="Mark the answer and copy it."
      isMain={isMain}
      // The word alone does not say what is copied.
      {...(isMain ? {} : { label: "Copy the answer" })}
    >
      {isMain ? "Copy the answer" : "Copy"}
    </CopyButton>
  );
}
