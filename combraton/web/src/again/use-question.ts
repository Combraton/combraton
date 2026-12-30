// The question before a new run: whether it can start, its start, and what happens meanwhile.
import type { CallError, RunView, WorkView } from "@combraton/drawing/views";
import { useEffect, useEffectEvent, useState } from "react";

import { newsOf } from "../receipt/words.ts";
import type { Answered } from "../use-answer.ts";
import { type StartRun, usePressRun } from "../work/use-start-run.ts";
import { openRunOf } from "./start-words.ts";

/** A question before a new run, with all that can change while somebody reads it. */
export interface Question {
  /** The number that the new run gets. `null` until the server has said what it would be. */
  readonly number: number | null;
  /** Why no new run can start now. */
  readonly problem: CallError | null;
  readonly start: StartRun;
  /** Run was pressed, and the new run is not on the page yet. */
  readonly isStarting: boolean;
  /** Another run that began while the person read, in a second window or by a clock. */
  readonly other: RunView | null;
}

/** What changes with every news that another run could depend on. */
export const newsOfWork = ({ version, runs }: WorkView): string =>
  `${version} ${runs.map((run) => `${run.runId} ${newsOf(run)}`).join()}`;

/** The answer of the server, or `null` while it is about another drawing than the page shows. */
export const toldNow = <Told extends { readonly version: number }>(
  { value, problem }: Answered<Told>,
  { version }: WorkView,
): Told | null => (problem === null && value?.version === version ? value : null);

/** Starts the run once. `onBegan` leads to it as soon as the page has it. */
export function useQuestion(
  work: WorkView,
  {
    number,
    problem,
    begin,
    onBegan,
  }: Pick<Question, "number" | "problem"> & {
    readonly begin: (now: {
      readonly seen: number;
      readonly number: number;
    }) => Promise<{ readonly runId: string }>;
    readonly onBegan: () => void;
  },
): Question {
  const { version, runs } = work;
  const [beganId, setBegan] = useState<string | null>(null);
  const start = usePressRun(version, async (seen) => {
    if (number === null) return;
    const { runId } = await begin({ seen, number });
    setBegan(runId);
  });
  const isStarting = start.starting || beganId !== null;
  const isThere = beganId !== null && runs.some(({ runId }) => runId === beganId);
  const leave = useEffectEvent(onBegan);
  useEffect(() => {
    if (isThere) leave();
  }, [isThere]);
  const other = isStarting ? null : (openRunOf(work) ?? null);
  // The run that begins here is what stands in the way of another one.
  return { number, problem: isStarting ? null : problem, start, isStarting, other };
}
