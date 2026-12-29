// The copy of the project that the agent in the chat about a workflow reads: what it is told about it.
import { describe, expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as NodeServices from "@effect/platform-node/NodeServices";

import { type Handlers, WorkflowReading } from "../src/index.ts";
import { layerStore, Store } from "../src/store.ts";
import { ended, started } from "./examples.ts";
import { talkAbout } from "./talk-about-work.ts";
import {
  layerDatabase,
  makeTestPlace,
  pushAll,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const time = String.raw`\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z`;
const madeAt = new RegExp(
  `^# Your copy of the project\nIt was made ${time}, from the files as they were then\\.`,
  "m",
);
const noneBefore =
  "Combraton merged no run of this workflow before that. Of a merge outside of Combraton it does not know.";
const inIt = new RegExp(
  `The run that began ${time} was merged into the project before that, at ${time}, so what its steps changed is in it\\.`,
);
const maybeInIt = new RegExp(
  `The run that began ${time} was merged into the project while the copy was made, so what its steps changed may be in it, or only a part of it\\.`,
);

/** Goes on when the clock shows another time than now, so that two saved times are not the same. */
const laterMoment = Effect.flatMap(Clock.currentTimeMillis, (before) =>
  Clock.currentTimeMillis.pipe(Effect.repeat({ until: (now) => now > before + 1 })),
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
          expect(text).toContain(noneBefore);
          // Codex gets no tool for files, because a saved rule can let its commands out of the sandbox.
          expect(text).toContain("In Codex you have no tool that opens a file");

          yield* merge;
          const later = yield* (yield* WorkflowReading).state(chat, {});
          expect(later).toMatch(madeAt);
          expect(later).toContain(noneBefore);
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
          expect(text).not.toContain(noneBefore);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is the true time after a first question that nobody could answer", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, merge } = yield* merged(place, server);
          const { create } = place.folders;
          let copies = 0;
          const counted: typeof create = (from) =>
            Effect.andThen(
              Effect.sync(() => copies++),
              create(from),
            );
          Object.assign(place.folders, { create: counted });
          place.agents.ready = [];
          const refused = yield* Effect.flip(talkAbout(server, workId));
          expect(refused).toMatchObject({ message: "No agent that can answer here is ready." });
          // One that was made now would stay, and get the time of the next question.
          expect(copies).toBe(0);

          yield* merge;
          place.agents.ready = ["claude"];
          yield* talkAbout(server, workId);
          expect(copies).toBe(1);
          expect(place.agents.talk.begun[0]?.text).toMatch(inIt);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is that a run may be in it that was merged while it was made", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, merge } = yield* merged(place, server);
          const { create, mergeInto } = place.folders;
          const begun = yield* Deferred.make<void>();
          const copied = yield* Deferred.make<void>();
          // The files go over, then the copy is made, and only then the merge is written down.
          const slowMerge: typeof mergeInto = (how) =>
            mergeInto(how).pipe(
              Effect.tap(() => Deferred.succeed(begun, undefined)),
              Effect.tap(() => Deferred.await(copied)),
              Effect.tap(() => laterMoment),
            );
          const during: typeof create = (from) =>
            Deferred.await(begun).pipe(
              Effect.andThen(laterMoment),
              Effect.andThen(create(from)),
              Effect.tap(() => Deferred.succeed(copied, undefined)),
            );
          Object.assign(place.folders, { create: during, mergeInto: slowMerge });
          yield* Effect.all([talkAbout(server, workId), merge], { concurrency: 2 });
          const text = place.agents.talk.begun[0]?.text ?? "";
          expect(text).toMatch(maybeInIt);
          expect(text).not.toContain(noneBefore);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.live("is a new time when nobody knows how old the copy is", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const fs = yield* FileSystem.FileSystem;
      const { workId, chatId } = yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const work = yield* merged(place, server);
          return { ...work, chatId: yield* talkAbout(server, work.workId) };
        }),
      );
      const folder = place.agents.talk.begun[0]?.folder ?? "";
      yield* fs.writeFileString(`${folder}/old.txt`, "From the old copy");
      // As the app leaves it when it is stopped while the archive takes the copy away.
      yield* Effect.flatMap(Store, ({ changeWork }) =>
        changeWork(workId, (work) => Effect.succeed({ ...work, workflowChat: { chatId, folder } })),
      ).pipe(Effect.provide(layerStore.pipe(Layer.provide(layerDatabase(place.database)))));
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          yield* talkAbout(server, workId);
          expect(yield* fs.exists(`${folder}/old.txt`)).toBe(false);
          expect(yield* (yield* WorkflowReading).state(chatId, {})).toMatch(madeAt);
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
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
