// Whose notes a step is not told, and whose quotes of the person count as the person's.
import type { OtherPath, WordsOfRun } from "@combraton/memory";
import type { RunLog } from "@combraton/runner";
import * as Effect from "effect/Effect";

import type { Chats } from "./chats.ts";
import { otherPathOf } from "./new-run.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";
import { quotesNow } from "./words-now.ts";

/** The other path as `run` sees it. Of its steps, only those that were taken over had the files of here. */
const seenFrom = (run: RunRecord, runs: readonly RunRecord[]): OtherPath | null => {
  const other = otherPathOf(run, runs);
  if (other === undefined) return null;
  const isSecond = run.branchedFrom?.runId === other.runId;
  const steps = isSecond ? run.plan.reused.map((one) => one.stepId) : [];
  return { runId: other.runId, taken: { steps, before: run.startedAt } };
};

/** What `ask` of the memory has to know about the runs of a project. */
export interface WhatCounts {
  /** Whose notes are not told. */
  readonly otherPaths: readonly OtherPath[];
  /**
   * Steps whose goal or own text the person changed for one try. What such a step notes as a decision
   * can be of these words, so nobody is told it before the person's yes.
   */
  readonly unsureSteps: readonly { readonly runId: string; readonly stepId: string }[];
  /**
   * Whose quotes count as the person's: runs of other work, merged, or done and not put away. A run
   * from before the app kept all that the person wrote is none of them.
   */
  readonly settledRuns: readonly string[];
  /** The notes that the person left out for the step that asks. */
  readonly without?: readonly string[];
  /** What the person wrote for each of these runs, as it is now. */
  readonly wordsNow: (runIds: readonly string[]) => Effect.Effect<ReadonlyMap<string, WordsOfRun>>;
}

/** Whether a run came to a good end: merged, or done in a work that is not put away. */
export const isSettled = ({ mergedAt, view }: RunRecord, isPutAway: boolean) =>
  mergedAt !== null || (view?.state === "done" && !isPutAway);

const unsureIn = ({ runId, plan: { given } }: RunRecord) =>
  given?.changes.some(({ part }) => part === "goal" || part === "brief")
    ? [{ runId, stepId: given.stepId }]
    : [];

/** The steps of this project that were given another goal or another text for one try. */
export const unsureSteps = Effect.fnUntraced(function* (projectId: string) {
  const runs = yield* (yield* Store).runs;
  return runs.filter(({ plan }) => plan.projectId === projectId).flatMap(unsureIn);
});

/**
 * What counts for this run, or for an agent that is in none. Left out are its own other path, and
 * in all other work each path that the person did not take when they merged the one beside it.
 */
export const whatCounts = Effect.fnUntraced(function* (projectId: string, run: RunRecord | null) {
  const runs = (yield* (yield* Store).runs).filter(({ plan }) => plan.projectId === projectId);
  const merged = runs.filter(({ mergedAt }) => mergedAt !== null);
  const own = run === null ? null : seenFrom(run, runs);
  const notTaken = merged.map((one) => seenFrom(one, runs));
  const works = (yield* (yield* Store).works).filter(({ archived }) => archived);
  const putAway = new Set(works.map(({ workId }) => workId));
  const here = Effect.provideContext(yield* Effect.context<Chats | RunLog | Store>());
  const counts: WhatCounts = {
    otherPaths: [own, ...notTaken]
      .filter((path) => path !== null)
      .filter(({ runId }) => runId !== run?.runId),
    unsureSteps: runs.flatMap(unsureIn),
    settledRuns: runs
      .filter((one) => one.workId !== run?.workId && one.plan.wroteBefore !== undefined)
      .filter((one) => isSettled(one, putAway.has(one.workId)))
      .map(({ runId }) => runId),
    wordsNow: (runIds) => here(quotesNow(runIds)),
  };
  return counts;
});
