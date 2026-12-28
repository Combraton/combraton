import type { CallError, WorkView } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { asCallError } from "../problems.ts";

/** Starting the drawing of one piece of work, and what stands in its way. */
export interface StartRun {
  readonly run: () => Promise<void>;
  readonly starting: boolean;
  /** The project was never asked how to prepare a folder. Ask, then run again. */
  readonly setupNeeded: boolean;
  readonly problem: CallError | null;
  /** The person does not want to answer the setup question now. */
  readonly giveUp: () => void;
  /** Shows what stood in the way of a change instead, so that only the newest problem is seen. */
  readonly tell: (problem: CallError | null) => void;
}

/** Starts the drawing that the page shows when the person presses Run. */
export function useStartRun(work: WorkView): StartRun {
  const { startRun } = useCalls();
  const { workId } = work;
  // The number of the drawing on the screen, which a save of ours can know before the news does.
  const { version } = useDrawingEdits(work);
  const [starting, setStarting] = useState(false);
  // What stood in the way, and the number that the press on Run named.
  const [refused, setRefused] = useState<{ problem: CallError; seen?: number } | null>(null);
  const problem = refused?.problem ?? null;
  const setupNeeded = refused?.seen !== undefined && problem?.reason === "setupNeeded";
  const run = async () => {
    // After the setup question goes what the first press named: the drawing that was looked at.
    const seen = setupNeeded ? refused?.seen : undefined;
    const named = seen ?? version;
    setStarting(true);
    setRefused(null);
    await startRun({ workId, seen: named }).catch((error: unknown) =>
      setRefused({ problem: asCallError(error), seen: named }),
    );
    setStarting(false);
  };
  return {
    run,
    starting,
    setupNeeded,
    problem: setupNeeded ? null : problem,
    giveUp: () => setRefused(null),
    tell: (next) => setRefused(next && { problem: next }),
  };
}
