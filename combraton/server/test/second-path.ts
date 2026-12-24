// A finished first path, and what the runner is told for the second one.
import type { RunEvent, RunInput } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { answers, asks, proved, started } from "./examples.ts";
import { pushAll, startWork, type TestPlace, watchUntil } from "./testkit.ts";

/** A finished run of the small drawing, and what the runner was told for its second path. */
export const finish = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Parameters<Parameters<TestPlace["whileOpen"]>[0]>[0],
  events: readonly RunEvent[] = proved,
) {
  const work = yield* startWork(server);
  yield* pushAll(place, work.runId, [...events, started("decide"), asks]);
  yield* pushAll(place, work.runId, [answers(0), { type: "finished" }]);
  yield* watchUntil(server, work.workId, ({ state }) => state === "done");
  return work;
});

/** What the runner was given for a run. */
export const lastStart = Effect.fnUntraced(function* ({ runner }: TestPlace, runId: string) {
  const all = yield* runner.orders.pipe(
    Effect.repeat({
      until: (orders) => orders.some((one) => one.order === "start" && one.input.runId === runId),
    }),
  );
  const starts = all.flatMap((one): RunInput[] => (one.order === "start" ? [one.input] : []));
  const input = starts.find((one) => one.runId === runId);
  if (input === undefined) throw new Error("The second path never began.");
  return input;
});
