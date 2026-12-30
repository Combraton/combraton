// What the buttons of a paused run send, and what the server said to it.
import type { RunView } from "@combraton/drawing/views";

import { useCalls } from "../calls.ts";
import { type Sending, useSend } from "../use-send.ts";

/** The answers to a pause. Each says whether the server took it. */
export interface PauseActions extends Pick<Sending, "off" | "problem"> {
  /** Goes on, or with `redo` tries the step again with this note, which can be empty. */
  readonly goOn: (redo: boolean, note: string) => Promise<boolean>;
  readonly end: () => Promise<boolean>;
}

/** The answers to the pause of this run. After one was taken all of them are off. */
export function usePauseActions({ runId }: RunView): PauseActions {
  const { continueRun, endRun } = useCalls();
  const { off, problem, send } = useSend();
  return {
    off,
    problem,
    goOn: (redo, note) => send(() => continueRun({ runId, redo, note })),
    end: () => send(() => endRun({ runId })),
  };
}
