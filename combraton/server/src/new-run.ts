import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { nothingSeen, type RunRecord } from "./records.ts";
import { runView } from "./view.ts";

/** A run in which nothing has happened yet, also as the page shows it. */
export const newRun = Effect.fnUntraced(function* (
  about: Pick<RunRecord, "workId" | "path" | "branchedFrom" | "plan">,
) {
  const run: RunRecord = {
    ...about,
    runId: about.plan.runId,
    folder: null,
    folderRemoved: null,
    trouble: null,
    startedAt: DateTime.formatIso(yield* DateTime.now),
    endedAt: null,
    mergedAt: null,
    view: null,
    eventsSeen: 0,
    receipt: null,
    seen: nothingSeen,
  };
  return { ...run, view: runView(run, []) };
});

/** The run whose results this one took over, or `null` when it began at the first step. */
export const sourceIdOf = ({
  branchedFrom,
  plan,
}: Pick<RunRecord, "branchedFrom" | "plan">): string | null =>
  branchedFrom?.runId ?? plan.begunFrom?.runId ?? null;

/** The runs of a work that are no second path, each with the number that the person knows it by. */
export const numberedRuns = (runs: readonly RunRecord[]) =>
  runs.filter(({ path }) => path === "first").map((run, place) => ({ run, number: place + 1 }));

/** The other path of the same piece of work. One that was ended before it had a folder is none. */
export const otherPathOf = (run: RunRecord, runs: readonly RunRecord[]) =>
  runs.find(
    ({ runId, branchedFrom, folder, endedAt }) =>
      (branchedFrom?.runId === run.runId || run.branchedFrom?.runId === runId) &&
      (folder !== null || endedAt === null),
  );
