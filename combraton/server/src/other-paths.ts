// Whose notes a step is not told: those of a path that has other files, or that the person did not take.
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

/**
 * The paths that do not count for this run, or for an agent that is in none: its own other path, and
 * in all other work each path that the person did not take when they merged the one beside it.
 */
export const pathsLeftOut = Effect.fnUntraced(function* (projectId: string, run: RunRecord | null) {
  const runs = (yield* (yield* Store).runs).filter(({ plan }) => plan.projectId === projectId);
  const merged = runs.filter(({ mergedAt }) => mergedAt !== null);
  const own = run === null ? null : seenFrom(run, runs);
  const notTaken = merged.map((one) => seenFrom(one, runs));
  return [own, ...notTaken]
    .filter((path) => path !== null)
    .filter(({ runId }) => runId !== run?.runId);
});
