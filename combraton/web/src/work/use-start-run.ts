import type { CallError, WorkView } from "@combraton/drawing/views";
import { createContext, useState } from "react";

import { useCommandsToRead } from "../bars/commands-to-read.tsx";
import { useCalls } from "../calls.ts";
import { useDrawingEdits } from "../edit/use-drawing-edits.ts";
import { asCallError } from "../problems.ts";

/** Starting the drawing of one piece of work, and what stands in its way. */
export interface StartRun {
  /** Every way to start a draft comes here: Run, its key, and "Save and run". */
  readonly run: () => Promise<void>;
  readonly starting: boolean;
  /** The project was never asked how to prepare a folder. Ask, then run again. */
  readonly setupNeeded: boolean;
  readonly problem: CallError | null;
  /** The person does not want to answer the setup question now, or did something else since. */
  readonly giveUp: () => void;
  /** How often Run was pressed here. */
  readonly presses: number;
}

/**
 * The last press on Run, for what else can be refused beside it: only the newest refusal is shown.
 * Without a drawing there is no Run.
 */
export const RunPressedContext = createContext<Pick<StartRun, "presses" | "giveUp">>({
  presses: 0,
  giveUp: () => undefined,
});

/** Starts the first run of the drawing on the screen. `makeRoom` clears the page right before that. */
export function useStartRun(work: WorkView, makeRoom: () => void): StartRun {
  const { startRun } = useCalls();
  const { workId } = work;
  // The number of the drawing on the screen, which a save of ours can know before the news does.
  const { version } = useDrawingEdits(work);
  return usePressRun(version, (seen) => {
    makeRoom();
    return startRun({ workId, seen });
  });
}

/**
 * One press on Run, for every run that a person starts. While a command in the drawing was not read,
 * the press shows that command and starts nothing. `shown` is what stands on the screen, such as the number
 * of the drawing, and `start` gets it as it was at the press.
 */
export function usePressRun<Shown>(
  shown: Shown,
  start: (seen: Shown) => Promise<unknown>,
): StartRun {
  const { askFirst } = useCommandsToRead();
  const [starting, setStarting] = useState(false);
  const [presses, setPresses] = useState(0);
  // What stood in the way, and what the press on Run named.
  const [refused, setRefused] = useState<{ problem: CallError; seen: Shown } | null>(null);
  const setupNeeded = refused?.problem.reason === "setupNeeded";
  const run = async () => {
    // After the setup question goes what the first press named: the drawing that was looked at.
    if (!setupNeeded && !askFirst()) return;
    const seen = setupNeeded ? refused.seen : shown;
    setStarting(true);
    setPresses((before) => before + 1);
    setRefused(null);
    await start(seen).catch((error: unknown) => setRefused({ problem: asCallError(error), seen }));
    setStarting(false);
  };
  return {
    run,
    starting,
    setupNeeded,
    problem: setupNeeded || refused === null ? null : refused.problem,
    giveUp: () => setRefused(null),
    presses,
  };
}
