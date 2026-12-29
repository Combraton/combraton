import type { RunAnswer } from "@combraton/drawing/views";
import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { wholeAnswer } from "./result-words.ts";

/** Copies the whole answer as the agent wrote it. `isMain` where there is nothing else to do. */
export function CopyAnswer({
  answer,
  isMain = false,
}: {
  readonly answer: RunAnswer;
  readonly isMain?: boolean;
}) {
  const { copyText } = useHost();
  const [said, setSaid] = useState("");
  const copy = () =>
    void copyText(wholeAnswer(answer)).then(
      () => setSaid("Copied."),
      () => setSaid("The browser did not allow copying. Mark the answer and copy it."),
    );
  return (
    <>
      <Button
        look={isMain ? "main" : "normal"}
        size={isMain ? "normal" : "small"}
        // The word alone does not say what is copied.
        aria-label={isMain ? undefined : "Copy the answer"}
        onClick={copy}
      >
        <CopyIcon aria-hidden />
        {isMain ? "Copy the answer" : "Copy"}
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {said}
      </span>
    </>
  );
}
