// Whose notes a step is not told, and whose quotes of the person count as the person's.
import type { OtherPath } from "@combraton/memory";
import * as Effect from "effect/Effect";

import { otherPathOf } from "./new-run.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";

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
  /** Whose quotes count as the person's: runs of other work, merged, or done and not put away. */
  readonly settledRuns: readonly string[];
}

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
  const isSettled = ({ mergedAt, view, workId }: RunRecord) =>
    mergedAt !== null || (view?.state === "done" && !putAway.has(workId));
  const counts: WhatCounts = {
    otherPaths: [own, ...notTaken]
      .filter((path) => path !== null)
      .filter(({ runId }) => runId !== run?.runId),
    settledRuns: runs
      .filter((one) => one.workId !== run?.workId && isSettled(one))
      .map(({ runId }) => runId),
  };
  return counts;
});
