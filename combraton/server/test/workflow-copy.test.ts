// The copy of the project that the agent in the chat about a workflow reads: what it is told about it.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeServices from "@effect/platform-node/NodeServices";

import { type Handlers, WorkflowReading } from "../src/index.ts";
import { ended, started } from "./examples.ts";
import { talkAbout } from "./talk-about-work.ts";
import { makeTestPlace, pushAll, startWork, type TestPlace, watchUntil } from "./testkit.ts";

const time = String.raw`\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z`;
const madeAt = new RegExp(
  `^# Your copy of the project\nIt was made ${time}, from the files as they were then\\.`,
  "m",
);
const notInIt =
  "No run of this workflow was merged into the project before that, so what its steps changed is not in it.";
const inIt = new RegExp(
  `The run that began ${time} was merged into the project before that, at ${time}, so what its steps changed is in it\\.`,
);

/** A run to its end, and its merge, as the person does it after a look at the list. */
const merged = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const { workId, runId } = yield* startWork(server);
  const approved = ended("review", { verdict: "approved" });
  const done = [started("build"), ended("build"), started("review"), approved] as const;
  yield* pushAll(place, runId, [...done, { type: "finished" }]);
  yield* watchUntil(server, workId, ({ state }) => state === "done");
  const merge = Effect.gen(function* () {
    const { state: seen } = yield* server.toMerge({ runId });
    expect(yield* server.merge({ runId, seen })).toMatchObject({ result: "merged" });
  });
  return { workId, merge };
});

describe("what the agent is told about its copy of the project", () => {
  it.live("is when it was made, and that a merge after that is not in it", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, merge } = yield* merged(place, server);
          const chat = yield* talkAbout(server, workId);
          const text = place.agents.talk.begun[0]?.text ?? "";
          expect(text).toMatch(madeAt);
          expect(text).toContain(notInIt);
          // Codex gets no tool for files, because a saved rule can let its commands out of the sandbox.
          expect(text).toContain("In Codex you have no tool that opens a file");

          yield* merge;
          const later = yield* (yield* WorkflowReading).state(chat, {});
          expect(later).toMatch(madeAt);
          expect(later).toContain(notInIt);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is that a run is in it that was merged before the first question", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, merge } = yield* merged(place, server);
          yield* merge;
          yield* talkAbout(server, workId);
          const text = place.agents.talk.begun[0]?.text ?? "";
          expect(text).toMatch(inIt);
          expect(text).not.toContain(notInIt);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is the new time when the archive took the old copy away", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, merge } = yield* merged(place, server);
          const chat = yield* talkAbout(server, workId);
          yield* merge;
          yield* server.archiveWork({ workId, archived: true });
          const folder = place.agents.talk.begun[0]?.folder ?? "";
          yield* fs.exists(folder).pipe(Effect.repeat({ until: (isThere) => !isThere }));
          yield* server.archiveWork({ workId, archived: false });
          expect(yield* talkAbout(server, workId)).toBe(chat);
          expect(yield* (yield* WorkflowReading).state(chat, {})).toMatch(inIt);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
