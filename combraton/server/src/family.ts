// Runs that share steps: a run, its new path, and every run that began from a step of one of them.
// Their files hold the same changes, so only one of them can ever go into the person's folder.
import { capital, thePath } from "@combraton/drawing";
import * as Effect from "effect/Effect";

import { mayBeMerged, notNow, runItAgain } from "./errors.ts";
import { otherPathOf } from "./new-run.ts";
import type { RunRecord } from "./records.ts";
import { numberedRuns } from "./run-list.ts";
import { Store } from "./store.ts";

type Beginning = Pick<RunRecord, "branchedFrom" | "plan">;

/** The run whose results this one took over, or `null` when it began at the first step. */
export const sourceIdOf = ({ branchedFrom, plan }: Beginning): string | null =>
  branchedFrom?.runId ?? plan.begunFrom?.runId ?? null;

/** The run that everything in this one goes back to. It is this one when it took nothing over. */
export function rootOf(run: RunRecord, runs: readonly RunRecord[]): RunRecord {
  const source = runs.find(({ runId }) => runId === sourceIdOf(run));
  return source === undefined ? run : rootOf(source, runs);
}

/** The other runs that share steps with this one. */
export const relativesOf = (run: RunRecord, runs: readonly RunRecord[]) => {
  const { runId } = rootOf(run, runs);
  return runs.filter((one) => one.runId !== run.runId && rootOf(one, runs).runId === runId);
};

/** How a sentence about `run` calls another one of the same work. */
export const nameBeside = (run: RunRecord, other: RunRecord, runs: readonly RunRecord[]) => {
  if (otherPathOf(run, runs)?.runId === other.runId) return thePath[other.path];
  const first = other.branchedFrom?.runId ?? other.runId;
  const number = numberedRuns(runs).find((one) => one.run.runId === first)?.number;
  return `${other.path === "second" ? "the new path of " : ""}run ${number}`;
};

/** Refuses a run when one that shares steps with it is in the person's folder, or may be there. */
export const refuseOtherMerged = Effect.fnUntraced(function* (
  run: RunRecord,
  so = "so this one cannot go there too",
) {
  const runs = yield* (yield* Store).runsOf(run.workId);
  const relatives = relativesOf(run, runs);
  const merged = relatives.find(({ mergedAt }) => mergedAt !== null);
  if (merged) {
    const name = capital(nameBeside(run, merged, runs));
    return yield* notNow(`${name} is in your folder already, ${so}.`, runItAgain);
  }
  const merging = relatives.find(({ seen }) => seen.merging);
  if (merging) return yield* mayBeMerged(nameBeside(run, merging, runs));
});
