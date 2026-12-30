// What another run would be, asked anew at every news, and its start.
import type { CallError, RunAgain, RunView, WorkView } from "@combraton/drawing/views";
import { useCallback, useEffect, useEffectEvent, useState } from "react";

import { useCalls } from "../calls.ts";
import { newsOf } from "../receipt/words.ts";
import { useAnswer } from "../use-answer.ts";
import { type StartRun, usePressRun } from "../work/use-start-run.ts";
import { openRunOf } from "./start-words.ts";

/** The question before another run, with all that can change while somebody reads it. */
export interface RunAgainQuestion {
  /** `null` while the server looks, and while its answer is about another drawing than the page shows. */
  readonly told: RunAgain | null;
  /** Why no other run can start now. */
  readonly problem: CallError | null;
  readonly start: StartRun;
  /** Run was pressed, and the new run is not on the page yet. */
  readonly isStarting: boolean;
  /** Another run that began while the person read, in a second window or by a clock. */
  readonly other: RunView | null;
}

/** Asks, and starts the run once. `onBegan` leads to it as soon as the page has it. */
export function useRunAgain(work: WorkView, onBegan: () => void): RunAgainQuestion {
  const { toRunAgain, runAgain } = useCalls();
  const { workId, version, runs } = work;
  const ask = useCallback(() => toRunAgain({ workId }), [toRunAgain, workId]);
  const news = runs.map((run) => `${run.runId} ${newsOf(run)}`).join();
  const { value, problem } = useAnswer(ask, `${version} ${news}`);
  const told = problem === null && value?.version === version ? value : null;
  const [beganId, setBegan] = useState<string | null>(null);
  const start = usePressRun(version, async (seen) => {
    if (told === null) return;
    const { runId } = await runAgain({ workId, seen, number: told.number });
    setBegan(runId);
  });
  const isStarting = start.starting || beganId !== null;
  const isThere = beganId !== null && runs.some(({ runId }) => runId === beganId);
  const leave = useEffectEvent(onBegan);
  useEffect(() => {
    if (isThere) leave();
  }, [isThere]);
  return { told, problem, start, isStarting, other: isStarting ? null : (openRunOf(work) ?? null) };
}
