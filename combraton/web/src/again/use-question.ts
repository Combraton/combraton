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
export const newsOfWork = ({ version, goal, runs }: WorkView): string =>
  `${version} ${runs.map((run) => `${run.runId} ${newsOf(run)}`).join()} ${goal}`;

/** The answer of the server, or `null` while it is about another drawing than the page shows. */
export const toldNow = <Told extends { readonly version: number }>(
  { value, problem }: Answered<Told>,
  { version }: WorkView,
): Told | null => (problem === null && value?.version === version ? value : null);

/** What the server said that the new run would be. The start names it, and the server refuses another one. */
interface ToldRun {
  readonly number: number;
  /** Left out where it cannot become another one while the question stands there. */
  readonly goal?: string;
}

/** Starts the run once. `onBegan` leads to it as soon as the page has it. */
export function useQuestion(
  work: WorkView,
  {
    told,
    problem,
    begin,
    onBegan,
  }: Pick<Question, "problem"> & {
    /** `null` until the server has said it of the drawing on the page. */
    readonly told: ToldRun | null;
    readonly begin: (
      now: ToldRun & { readonly seen: number },
    ) => Promise<{ readonly runId: string }>;
    readonly onBegan: () => void;
  },
): Question {
  const { version, runs } = work;
  const number = told?.number ?? null;
  const [beganId, setBegan] = useState<string | null>(null);
  const start = usePressRun(told && { ...told, seen: version }, async (now) => {
    if (now === null) return;
    const { runId } = await begin(now);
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
