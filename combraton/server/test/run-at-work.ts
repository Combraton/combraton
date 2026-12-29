// A run whose folder a test changes as an agent would, with the points that the runner saves.
import type { WorkView } from "@combraton/drawing/views";
import type { RunEvent, StepEnd } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import { ended, started } from "./examples.ts";
import { lastStart } from "./second-path.ts";
import { pushAll, startWork, type TestPlace, watchUntil } from "./testkit.ts";

const hasStepIn =
  (stepId: string, round: number, state: string) =>
  ({ runs }: WorkView) =>
    (runs[0]?.steps ?? []).some(
      (one) => one.stepId === stepId && one.round === round && one.state === state,
    );

/** What a test does in the run, and what it asks about it. */
export const runAtWork = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const fs = yield* FileSystem.FileSystem;
  const words = yield* Queue.unbounded<string | null>();
  place.agents.doing = () => Stream.fromQueue(words);
  const { workId, runId } = yield* startWork(server);
  const { folder } = yield* lastStart(place, runId);
  const isNews = (after: number) =>
    watchUntil(server, workId, ({ runs }) => (runs[0]?.filesNews ?? 0) > after);
  const isIn = (stepId: string, round: number, state: string) =>
    watchUntil(server, workId, hasStepIn(stepId, round, state));
  const push = (...events: readonly RunEvent[]) => pushAll(place, runId, events);
  return {
    runId,
    workId,
    folder,
    push,
    write: Effect.fnUntraced(function* (name: string, text: string) {
      const file = `${folder}/${name}`;
      yield* fs.makeDirectory(file.slice(0, file.lastIndexOf("/")), { recursive: true });
      yield* fs.writeFileString(file, text);
    }),
    remove: (name: string) => fs.remove(`${folder}/${name}`),
    /** The agent does something, and the page hears that files may have changed. */
    untilNews: Effect.gen(function* () {
      const before = (yield* isNews(0)).runs[0]?.filesNews ?? 0;
      yield* Queue.offer(words, `Editing after ${before}`);
      yield* isNews(before);
    }),
    /** Begins a step with a point of the files as they are now, as the runner does. */
    begin: Effect.fnUntraced(function* (stepId: string, round = 1) {
      const filesBefore = yield* place.folders.save(folder);
      yield* push({ ...started(stepId, round), filesBefore } as RunEvent);
      yield* isIn(stepId, round, "working");
      return filesBefore;
    }),
    end: Effect.fnUntraced(function* (stepId: string, end: Partial<StepEnd>, round = 1) {
      yield* push(ended(stepId, end, round));
      yield* isIn(stepId, round, "done");
    }),
    files: () => server.runFiles({ runId }),
    lines: (name: string, stepId: string | null = null, round: number | null = null) =>
      server.runFileLines({ runId, path: name, stepId, round }),
    changesTab: (stepId: string, round: number | null = null) =>
      Effect.map(server.stepDetails({ runId, stepId, round }), ({ changedFiles }) => changedFiles),
  };
});
