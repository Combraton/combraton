// Choosing a path: the button. It never merges by itself, it opens the question.
import type { RunView } from "@combraton/drawing/views";
import { useState } from "react";

import { Button } from "../parts/button.tsx";
import { TakeDialog } from "./take-dialog.tsx";
import type { Merged } from "./take-notes.tsx";
import { thePath } from "./words.ts";

/** Why a path cannot be merged now, or `null` when it can. */
export const waitWords = (run: RunView): string | null => {
  if (run.folderRemoved) return "You removed its folder, so it cannot be merged any more.";
  if (run.state === "running") return "It is still working.";
  return run.state === "needsYou" ? "It waits for your answer first." : null;
};

/**
 * The button that starts a merge. It asks first, with the list of what would change. What nobody
 * checked has to stand beside it: outside of the Result, `TakeBeside` shows both.
 */
export function TakePath({
  run,
  paths,
  look = "main",
  onTaken,
}: {
  readonly run: RunView;
  readonly paths: number;
  /** "normal" for the first path, where both are compared. */
  readonly look?: "main" | "normal";
  readonly onTaken: (result: Merged) => void;
}) {
  const [asking, setAsking] = useState(false);
  const wait = waitWords(run);
  return (
    <div className="flex flex-col items-start gap-1">
      <Button look={look} disabled={wait !== null} onClick={() => setAsking(true)}>
        {paths > 1 ? `Take ${thePath[run.path]}` : "Merge into your folder"}
      </Button>
      {wait === null ? null : <p className="text-xs text-muted-foreground">{wait}</p>}
      {asking ? (
        <TakeDialog run={run} paths={paths} onTaken={onTaken} onClose={() => setAsking(false)} />
      ) : null}
    </div>
  );
}
