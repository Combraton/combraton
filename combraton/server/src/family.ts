// Runs that share steps: a run, its new path, and every run that began from a step of one of them.
// Only one of them can ever go into the person's folder: with two it would hold a mix of both, such as
// a file that only the first one made, and no command ever ran on that.
import { capital, thePath } from "@combraton/drawing";
import * as Effect from "effect/Effect";

import { mayBeMerged, notNow, runItAgain } from "./errors.ts";
import { numberedRuns, otherPathOf, sourceIdOf } from "./new-run.ts";
import type { RunRecord } from "./records.ts";
import { Store } from "./store.ts";

/** The run whose results `run` took over, if there is one. */
export const sourceOf = (run: RunRecord, runs: readonly RunRecord[]): RunRecord | undefined => {
  const sourceId = sourceIdOf(run);
  return sourceId === null ? undefined : runs.find(({ runId }) => runId === sourceId);
};

/** The run that everything in this one goes back to. It is this one when it took nothing over. */
export function rootOf(run: RunRecord, runs: readonly RunRecord[]): RunRecord {
  const source = sourceOf(run, runs);
  return source === undefined ? run : rootOf(source, runs);
}

/** The run that did a step, also when others took it over from there. A chat did its own card. */
export function whoDid(run: RunRecord, stepId: string, runs: readonly RunRecord[]): RunRecord {
  const source = sourceOf(run, runs);
  // A loop may have sent the work back to it here since, and its card knows that.
  const isTaken =
    run.view?.steps.find((step) => step.stepId === stepId)?.reused ??
    run.plan.reused.some((step) => step.stepId === stepId);
  return isTaken && source !== undefined ? whoDid(source, stepId, runs) : run;
}

/** The other runs that share steps with this one. */
export const relativesOf = (run: RunRecord, runs: readonly RunRecord[]) => {
  const { runId } = rootOf(run, runs);
  return runs.filter((one) => one.runId !== run.runId && rootOf(one, runs).runId === runId);
};

/** What the person knows a run by, such as "run 4" or "the new path of run 4". */
export const nameOfRun = (run: RunRecord, runs: readonly RunRecord[]) => {
  const first = run.branchedFrom?.runId ?? run.runId;
  const number = numberedRuns(runs).find((one) => one.run.runId === first)?.number;
  const isPair = otherPathOf(run, runs) !== undefined;
  return `${isPair ? `${thePath[run.path]} of ` : ""}run ${number}`;
};

/** The same in a sentence about the run `beside` it: the other path of that one needs no number. */
const nameBeside = (run: RunRecord, beside: RunRecord, runs: readonly RunRecord[]) =>
  otherPathOf(beside, runs)?.runId === run.runId ? thePath[run.path] : nameOfRun(run, runs);

/**
 * Refuses a run when one that shares steps with it is in the person's folder, or may be there. `next`
 * finds out what the person can do then.
 */
export const refuseOtherMerged = Effect.fnUntraced(function* <R = never>(
  run: RunRecord,
  so = "so this one cannot go there too",
  next: Effect.Effect<string, never, R> = Effect.succeed(runItAgain),
) {
  const runs = yield* (yield* Store).runsOf(run.workId);
  const relatives = relativesOf(run, runs);
  const merged = relatives.find(({ mergedAt }) => mergedAt !== null);
  if (merged) {
    const name = capital(nameBeside(merged, run, runs));
    return yield* notNow(`${name} is in your folder already, ${so}.`, yield* next);
  }
  const merging = relatives.find(({ seen }) => seen.merging);
  if (merging) return yield* mayBeMerged(nameBeside(merging, run, runs));
});
