// Runs whose steps have saved files, for the tests about several runs of one piece of work.
import type { RunEvent } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import type { Handlers } from "../src/index.ts";
import { answers, asks, proved, started } from "./examples.ts";
import type { InServer } from "./plans.ts";
import { lastStart } from "./second-path.ts";
import { makeTestPlace, pushAll, startWork, type TestPlace, watchUntil } from "./testkit.ts";

/** The end of a run by itself. */
export const finished: RunEvent = { type: "finished" };
/** The person gives a run up. */
export const givenUp: RunEvent = { type: "ended" };
/** The last step of the small drawing, with the answer that keeps the work. */
export const decided: readonly RunEvent[] = [started("decide"), asks, answers(0)];

/**
 * Lets the runner report these events, and saves the files at each start as the real one does. An
 * agent's step writes `login.ts` in the folder of the run: its own name.
 */
export const pushWithFiles = Effect.fnUntraced(function* (
  place: TestPlace,
  runId: string,
  events: readonly RunEvent[],
) {
  const fs = yield* FileSystem.FileSystem;
  const { folder } = yield* lastStart(place, runId);
  for (const event of events) {
    if (event.type === "stepEnded" && event.end.changedFiles.length > 0) {
      yield* fs.writeFileString(`${folder}/login.ts`, event.stepId);
    }
    const hasFiles = event.type === "stepStarted" && event.stepId !== "decide";
    const filesBefore = hasFiles ? yield* place.folders.save(folder) : null;
    yield* pushAll(place, runId, [hasFiles ? { ...event, filesBefore } : event]);
  }
});

/** Waits until the page shows a run in this state. */
export const untilRunIs = (server: Handlers, workId: string, runId: string, state: string) =>
  watchUntil(server, workId, ({ runs }) =>
    runs.some((run) => run.runId === runId && run.state === state),
  );

/** The first run of a work, over and with saved files. It is done when nothing else is said. */
export const firstRun = Effect.fnUntraced(function* (
  place: TestPlace,
  server: Handlers,
  events: readonly RunEvent[] = [...proved, ...decided, finished],
) {
  const work = yield* startWork(server);
  yield* pushWithFiles(place, work.runId, events);
  const state = events.at(-1)?.type === "ended" ? "ended" : "done";
  yield* untilRunIs(server, work.workId, work.runId, state);
  return work;
});

/** The number of the drawing on the screen now. */
export const versionOf = (server: Handlers, workId: string) =>
  Effect.map(
    watchUntil(server, workId, () => true),
    ({ version }) => version,
  );

/** Presses "Run it again". */
export const again = Effect.fnUntraced(function* (server: Handlers, workId: string) {
  const seen = yield* versionOf(server, workId);
  const number = (yield* server.listRuns({ workId })).runs.length + 1;
  return (yield* server.runAgain({ workId, seen, number })).runId;
});

/** Merges a path as the person does, after a look at its list. */
export const mergeIt = Effect.fnUntraced(function* (server: Handlers, runId: string) {
  const { state: seen } = yield* server.toMerge({ runId });
  return yield* server.merge({ runId, seen });
});

/** A test with a server that is open. */
export const onServer = <E>(
  name: string,
  work: (
    place: TestPlace,
    server: Handlers,
  ) => Effect.Effect<void, E, FileSystem.FileSystem | InServer>,
) =>
  it.live(name, () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen((server) => work(place, server));
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
