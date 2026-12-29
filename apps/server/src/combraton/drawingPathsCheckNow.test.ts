// What a page sees of a real command while it works, also when the app is closed in the middle of it.
import type { CheckNow } from "@combraton/drawing/views";
import type { Handlers } from "@combraton/server";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import {
  agentStep,
  foldersOf,
  isOver,
  makePlace,
  onThisComputer,
  startWork,
} from "./drawingPathsTestkit.ts";
import { write } from "./folderTestkit.ts";

const slow = 60_000;

/** Prints how often it was started, waits for a file, and prints the end. */
const command =
  'sh -c "echo start >> starts.txt; cat starts.txt; while [ ! -f go.txt ]; do sleep 0.1; done; echo over"';

/** What a page sees first that is as the test waits for it. */
const seen = (
  server: Handlers,
  step: { readonly runId: string; readonly stepId: string },
  isIt: (now: CheckNow["atWork"]) => boolean,
) =>
  server.watchCheck(step).pipe(
    Stream.map(({ atWork }) => atWork),
    Stream.filter(isIt),
    Stream.runHead,
    Effect.flatMap(Effect.fromOption),
    Effect.timeout("20 seconds"),
  );

it.live(
  "a page sees what a command prints, from the beginning again after a restart of the app",
  () =>
    Effect.gen(function* () {
      const { told, open } = yield* makePlace({});
      const steps = [
        agentStep("first"),
        { kind: "check", id: "tests", name: "Tests", after: ["first"], command } as const,
      ];
      const { workId, runId } = yield* open((app) =>
        Effect.gen(function* () {
          const work = yield* startWork(app, steps);
          const step = { runId: work.runId, stepId: "tests" };
          const now = yield* seen(app.server, step, (check) => check !== null && check.text !== "");
          expect(now).toMatchObject({ round: 1, text: "start\n", isCut: false });
          return work;
        }),
      );
      yield* open(({ server, until }) =>
        Effect.gen(function* () {
          const step = { runId, stepId: "tests" };
          const now = yield* seen(server, step, (check) => check !== null && check.text !== "");
          expect(now).toMatchObject({ round: 1, text: "start\nstart\n", isCut: false });
          write(foldersOf(told)[0] ?? "", "go.txt", "");
          yield* until(workId, "first", isOver);
          yield* seen(server, step, (check) => check === null);
          const { command: ended } = yield* server.stepDetails({ ...step, round: null });
          expect(ended).toMatchObject({ exitCode: 0, output: "start\nstart\nover\n" });
        }),
      );
    }).pipe(onThisComputer),
  slow,
);
