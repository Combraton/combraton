// "Run it again": one more run of a piece of work, from its first step.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { answers, asks, ended, started, workflow } from "./examples.ts";
import { again, finished, firstRun, mergeIt, onServer } from "./more-runs.ts";
import { inDatabase } from "./old-folders.ts";
import { lastStart } from "./second-path.ts";
import { createWork, goal, makeTestPlace, startWork, watchUntil } from "./testkit.ts";

const read = (path: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) => fs.readFileString(path));

describe("run it again", () => {
  onServer(
    "says before what the new run is made from and what stays outside",
    Effect.fnUntraced(function* (place, server) {
      const fs = yield* FileSystem.FileSystem;
      const outside = `${place.project}-letter.txt`;
      yield* fs.writeFileString(outside, "sent");
      const made = [{ path: outside, what: "the letter" }];
      const { workId, runId } = yield* firstRun(place, server, [
        started("build"),
        ended("build", { changedFiles: ["login.ts"], made }),
        started("decide"),
        asks,
        answers(0),
        finished,
      ]);
      const told = yield* server.toRunAgain({ workId });
      expect(told).toMatchObject({ number: 2, version: 1, goal });
      expect(told.last).toMatchObject({
        number: 1,
        paths: [{ runId, changes: "notInYourFolder", line: "build is ready" }],
      });
      expect(told.outside).toMatchObject([{ path: outside, state: "there" }]);
      yield* mergeIt(server, runId);
      expect((yield* server.toRunAgain({ workId })).last.paths[0]?.changes).toBe("inYourFolder");
      yield* fs.remove(outside);
      expect((yield* server.toRunAgain({ workId })).outside).toEqual([]);
    }),
  );

  onServer(
    "starts at the first step, with the files of the project and not with those of the last run",
    Effect.fnUntraced(function* (place, server) {
      const { workId, runId } = yield* firstRun(place, server);
      expect(yield* read(`${(yield* lastStart(place, runId)).folder}/login.ts`)).toBe("build");
      const input = yield* lastStart(place, yield* again(server, workId));
      expect(input).toMatchObject({ goal, workflow, reused: [], continueChats: [] });
      expect(yield* read(`${input.folder}/login.ts`)).toBe("old");
    }),
  );

  onServer(
    "makes one run of two clicks at the same moment, and none of an older drawing",
    Effect.fnUntraced(function* (place, server) {
      const { workId } = yield* firstRun(place, server);
      const click = server.runAgain({ workId, seen: 1, number: 2 });
      const [one, two] = yield* Effect.all([click, click], { concurrency: 2 });
      expect(one).toEqual(two);
      expect((yield* server.listRuns({ workId })).runs).toHaveLength(2);
      yield* server.endRun(one);
      const other = { ...workflow, name: "Mend it better" };
      yield* server.changeWorkflow({ workId, basedOn: 1, workflow: other, values: {} });
      expect((yield* Effect.flip(server.runAgain({ workId, seen: 1, number: 2 }))).message).toBe(
        "This drawing has changed since you looked at it.",
      );
      expect((yield* server.listRuns({ workId })).runs).toHaveLength(2);
    }),
  );

  onServer(
    "is another button than Run, which starts only the first run",
    Effect.fnUntraced(function* (place, server) {
      const { workId } = yield* createWork(server);
      const refused = yield* Effect.flip(server.runAgain({ workId, seen: 1, number: 2 }));
      expect(refused).toMatchObject({
        message: "This work has not run yet.",
        nextAction: "Press Run for its first run.",
      });
      expect((yield* Effect.flip(server.toRunAgain({ workId }))).message).toBe(refused.message);
      const begun = yield* firstRun(place, server);
      expect(yield* Effect.flip(server.startRun({ workId: begun.workId, seen: 1 }))).toMatchObject({
        message: "This work has run already.",
        nextAction: "Press “Run it again” for another run.",
      });
    }),
  );

  onServer(
    "waits for the run that goes on now",
    Effect.fnUntraced(function* (_place, server) {
      const { workId } = yield* startWork(server);
      expect((yield* Effect.flip(server.toRunAgain({ workId }))).message).toBe(
        "This work is running already.",
      );
    }),
  );
});

describe("agents of an older run that nobody would see any more", () => {
  onServer(
    "hold back a new one while they still work",
    Effect.fnUntraced(function* (place, server) {
      const { workId } = yield* firstRun(place, server);
      place.agents.chatsAtWork.add("chat-build");
      const why = "An agent is still at work in an older run of this work.";
      expect((yield* Effect.flip(server.runAgain({ workId, seen: 1, number: 2 }))).message).toBe(
        why,
      );
      expect((yield* server.listRuns({ workId })).runs).toHaveLength(1);
      place.agents.chatsAtWork.clear();
      yield* again(server, workId);
    }),
  );

  it.live("hold it back also when the log of their run cannot be read", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const { workId } = yield* place.whileOpen((server) => firstRun(place, server));
      // The log says less than the page has seen, so it never comes to its end.
      yield* inDatabase(place, (sql) => sql`UPDATE runs SET events_seen = events_seen + 1`);
      place.agents.chatsAtWork.add("chat-build");
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* watchUntil(server, workId, () => true);
          expect(
            (yield* Effect.flip(server.runAgain({ workId, seen: 1, number: 2 }))).message,
          ).toContain("still at work in an older run");
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
