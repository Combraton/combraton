// What the person is told before "Run it again": what the new run knows of the last one, and what not.
import { describeChange, type Workflow } from "@combraton/drawing";
import type { CallInput, RunAgain, RunInList } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { onlyWords } from "./drawn.ts";
import { asInRun } from "./new-run.ts";
import { inList } from "./run-list.ts";
import { runResult } from "./run-result.ts";
import { goalToRun, hasNotRun, refuseOpenRun, workToRun } from "./start-run.ts";
import { Store } from "./store.ts";

/** The files outside that the agents of a run made and that are still there, or `null` if unknown. */
const outsideOf = ({ paths }: RunInList) =>
  Effect.forEach(paths, ({ runId }) => runResult({ runId })).pipe(
    Effect.timeout("10 seconds"),
    Effect.map((results) => {
      const there = results.flatMap(({ files }) => files).filter(({ state }) => state === "there");
      return there.filter(({ path }, at) => there.findIndex((one) => one.path === path) === at);
    }),
    Effect.catch((error) =>
      Effect.logWarning("Nobody can tell what a run made outside", { error }).pipe(Effect.as(null)),
    ),
  );

/** The paths of a run that ran another drawing than this one, each with what is different now. */
const drawingChangedSince = Effect.fnUntraced(function* ({ paths }: RunInList, drawn: Workflow) {
  const store = yield* Store;
  const runs = yield* Effect.forEach(paths, ({ runId }) => store.run(runId));
  return runs.flatMap(({ runId, plan }) => {
    const now = asInRun(plan, drawn);
    if (Equal.equals(plan.workflow, now)) return [];
    return [{ runId, what: describeChange(plan.workflow, now) ?? onlyWords }];
  });
});

/** What another run would be made from. It refuses what `runAgain` would refuse. */
export const toRunAgain = Effect.fn("toRunAgain")(function* ({ workId }: CallInput<"toRunAgain">) {
  const press = "press “Run it again”";
  const { work, workflow } = yield* workToRun(workId, press);
  const store = yield* Store;
  const runs = yield* store.runsOf(workId);
  const last = inList(runs).at(-1);
  if (last === undefined) return yield* hasNotRun();
  yield* refuseOpenRun(runs, workflow);
  const outside = yield* outsideOf(last);
  const drawingChanged = yield* drawingChangedSince(last, workflow);
  const told: RunAgain = {
    number: last.number + 1,
    version: work.version,
    goal: yield* goalToRun(work, press),
    // Read anew: the look at its result makes its receipt, when it has none yet.
    last: inList(yield* store.runsOf(workId)).at(-1) ?? last,
    outside,
    ...(drawingChanged.length > 0 && { drawingChanged }),
  };
  return told;
});
