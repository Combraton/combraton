// What becomes of the notes of a path when it, or the one beside it, is merged or goes on.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import type { Handlers } from "../src/index.ts";
import { ended } from "./examples.ts";
import { decide, finished, folderOf, makeGiven, memoryOf, textsOf, wrote } from "./path-notes.ts";
import {
  makeTestPlace,
  projectId,
  pushAll,
  runStateIs,
  startWork,
  watchUntil,
  type TestPlace,
} from "./testkit.ts";

/** Two paths that are both done. The second one took over the first step. */
const twoPaths = Effect.fnUntraced(function* (server: Handlers, place: TestPlace) {
  const { runId, workId } = yield* startWork(server);
  const first = [...wrote("build", "Built so"), ...wrote("review", "Local time")];
  yield* pushAll(place, runId, [...first, finished]);
  yield* watchUntil(server, workId, runStateIs("done"));
  const how = { stepId: "build", kind: "branch", note: "", by: null } as const;
  const second = yield* server.branchFrom({ runId, ...how });
  yield* watchUntil(server, workId, ({ runs }) => runs[1]?.now.includes("next step") ?? false);
  yield* pushAll(place, second.runId, [...wrote("review", "Use UTC"), finished]);
  yield* watchUntil(server, workId, ({ runs }) => runs[1]?.state === "done");
  return { workId, first: { runId }, second };
});
const mergeRun = Effect.fnUntraced(function* (server: Handlers, run: { readonly runId: string }) {
  const { state: seen } = yield* server.toMerge(run);
  expect(yield* server.merge({ ...run, seen })).toMatchObject({ result: "merged" });
});

it.live("after a merge the files of every note of the work are those of the person", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const fs = yield* FileSystem.FileSystem;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { second } = yield* twoPaths(server, place);
        const outdated = Effect.map(memoryOf(server), (all) =>
          textsOf(all.filter(({ maybeOutdated }) => maybeOutdated)),
        );
        yield* mergeRun(server, second);
        expect(yield* outdated).toEqual([]);
        yield* fs.writeFileString(`${place.project}/login.ts`, "changed by the person");
        expect(yield* outdated).toEqual(["Built so", "Local time", "Use UTC"]);
        const files = ["login.ts"];
        const still = { kind: "decision", text: "Built so", files, chatId: null } as const;
        yield* server.saveMemory({ projectId, ...still });
        expect(yield* outdated).toEqual(["Local time", "Use UTC"]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a merge settles nothing for an older run of the work that is no path of it", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const fs = yield* FileSystem.FileSystem;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        yield* pushAll(place, runId, [...wrote("build", "Older"), finished]);
        const { version: seen } = yield* watchUntil(server, workId, runStateIs("done"));
        const newer = yield* server.runAgain({ workId, seen, number: 2 });
        yield* watchUntil(
          server,
          workId,
          ({ runs: [run] }) => run?.runId === newer.runId && run.now.includes("next step"),
        );
        yield* pushAll(place, newer.runId, [...wrote("build", "Newer"), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        yield* mergeRun(server, newer);
        yield* fs.writeFileString(`${place.project}/login.ts`, "changed by the person");
        expect(yield* memoryOf(server)).toMatchObject([
          { text: "Newer", maybeOutdated: true },
          { text: "Older", maybeOutdated: false },
        ]);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live(
  "after a merge the path that was not taken advises no other work until a note is kept",
  () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      const given = makeGiven(place);
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, first, second } = yield* twoPaths(server, place);
          const before = yield* startWork(server);
          const open = yield* given(before.runId, "review");
          for (const text of ["Built so", "Local time", "Use UTC"]) {
            expect(open.others).toContain(`"${text}"`);
          }

          yield* mergeRun(server, second);
          const { version: seen } = yield* watchUntil(server, workId, () => true);
          const again = yield* server.runAgain({ workId, seen, number: 2 });
          yield* watchUntil(
            server,
            workId,
            ({ runs: [run] }) => run?.runId === again.runId && run.now.includes("next step"),
          );
          for (const { runId } of [before, again]) {
            const { others } = yield* given(runId, "review");
            expect(others).toContain('"Built so"');
            expect(others).toContain('"Use UTC"');
            expect(others).not.toContain('"Local time"');
          }
          expect((yield* given(first.runId, "review")).others).toContain('"Local time"');
          expect(textsOf(yield* memoryOf(server))).toContain("Local time");
          yield* decide(server, "Local time", true);
          expect((yield* given(again.runId, "review")).confirmed).toContain('"Local time"');
        }),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a step that the first path does again later is not one that was taken over", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const given = makeGiven(place);
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const about = { stepId: "review", round: 1, chatId: "chat-review", brief: "Review it" };
        const filesBefore = yield* place.folders.save(yield* folderOf(place, runId));
        const review = { type: "stepStarted", ...about, filesBefore } as const;
        yield* pushAll(place, runId, [...wrote("build", "Built so"), review]);
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[1]?.state === "working");
        const how = { stepId: "build", kind: "branch", note: "", by: null } as const;
        const second = yield* server.branchFrom({ runId, ...how });
        yield* watchUntil(
          server,
          workId,
          ({ runs }) => runs[1]?.now.includes("next step") ?? false,
        );
        yield* pushAll(place, runId, [ended("review"), ...wrote("build", "Built anew"), finished]);
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.state === "done");
        const { others } = yield* given(second.runId, "review");
        expect(others).toContain('"Built so"');
        expect(others).not.toContain('"Built anew"');
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
