// What the person is told before "Run it again": what the new run knows of the last one, and what not.
import type { CallInput, RunAgain, RunInList } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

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
  const told: RunAgain = {
    number: last.number + 1,
    version: work.version,
    goal: yield* goalToRun(work, press),
    // Read anew: the look at its result makes its receipt, when it has none yet.
    last: inList(yield* store.runsOf(workId)).at(-1) ?? last,
    outside,
  };
  return told;
});
