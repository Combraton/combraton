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
}

/** Starts the drawing that the page shows when the person presses Run. */
export function useStartRun(work: WorkView): StartRun {
  const { startRun } = useCalls();
  const { workId } = work;
  // The number of the drawing on the screen, which a save of ours can know before the news does.
  const { version } = useDrawingEdits(work);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<CallError | null>(null);
  const run = async () => {
    setStarting(true);
    setProblem(null);
    await startRun({ workId, seen: version }).catch((error: unknown) =>
      setProblem(asCallError(error)),
    );
    setStarting(false);
  };
  const setupNeeded = problem?.reason === "setupNeeded";
  return {
    run,
    starting,
    setupNeeded,
    problem: setupNeeded ? null : problem,
    giveUp: () => setProblem(null),
  };
}
