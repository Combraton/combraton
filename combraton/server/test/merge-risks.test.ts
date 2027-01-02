import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import { type MergeRisks, RunFolders, RunnerError } from "@combraton/runner";
import { layerFakeRunFolders } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import * as NodeServices from "@effect/platform-node/NodeServices";

import { Projects } from "../src/index.ts";
import { mergeRisksOf, sentencesOf } from "../src/merge-risks.ts";
import { layerStore } from "../src/store.ts";
import { runRecord } from "./examples.ts";
import { finish, lastStart } from "./second-path.ts";
import { makeTestPlace, type TestPlace } from "./testkit.ts";

const noRisks: MergeRisks = { linesLost: [], filesLost: [], hasMovedOn: false };
const unknown = "Nobody could check whether your own uncommitted lines stay.";
const movedOn =
  "Your folder has changed since this work started, and no command ran on both together.";

it("names at most five files, and those that are gone first", () => {
  expect(sentencesOf(noRisks)).toEqual([]);
  const linesLost = ["a", "b", "c", "d", "e"].map((name) => `${name}.mjs`);
  expect(sentencesOf({ linesLost, filesLost: ["notes.md"], hasMovedOn: true })).toEqual([
    "This takes away the file notes.md that you had never committed.",
    "This takes away lines in a.mjs that you had not committed.",
    "This takes away lines in b.mjs that you had not committed.",
    "This takes away lines in c.mjs that you had not committed.",
    "This takes away lines in d.mjs that you had not committed.",
    "And 1 more file.",
    movedOn,
  ]);
});

it("names the submodules whose changes stay behind", () => {
  expect(sentencesOf({ ...noRisks, submodulesChanged: ["libs/other"] })).toEqual([
    "This work changed something in the submodule libs/other. That does not come into your folder, so what worked here may not work there.",
  ]);
  const submodulesChanged = ["a", "b", "c", "d", "e", "f", "g"];
  expect(sentencesOf({ ...noRisks, submodulesChanged })).toEqual([
    "This work changed something in these submodules: a, b, c, d, e and 2 more. That does not come into your folder, so what worked here may not work there.",
  ]);
});

/** Lets the folders say this about each merge from now on. */
const answerWith = (place: TestPlace, answer: ReturnType<TestPlace["folders"]["mergeRisks"]>) =>
  Object.assign(place.folders, { mergeRisks: () => answer });

it.live("says before the merge what it takes away, and keeps that on the receipt", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const fs = yield* FileSystem.FileSystem;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId } = yield* finish(place, server);
        const { folder } = yield* lastStart(place, runId);
        yield* fs.writeFileString(`${folder}/login.ts`, "new");
        const { notProved: before, state: seen } = yield* server.toMerge({ runId });
        const lost = { ...noRisks, linesLost: ["login.ts"], hasMovedOn: true };
        answerWith(place, Effect.succeed(lost));
        const notProved = [
          ...before,
          "This takes away lines in login.ts that you had not committed.",
          movedOn,
        ];
        // What the person saw did not say it, so they must look again.
        expect(yield* server.merge({ runId, seen })).toEqual({ result: "notSeen" });
        const now = yield* server.toMerge({ runId });
        expect(now.notProved).toEqual(notProved);
        expect((yield* server.receipt({ runId })).notProved).toEqual(notProved);
        expect(yield* server.merge({ runId, seen: now.state })).toMatchObject({ result: "merged" });
        // From now on the receipt says what was so then.
        answerWith(place, Effect.succeed(noRisks));
        expect((yield* server.receipt({ runId })).notProved).toEqual(notProved);
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("opens the merge window also when nobody can tell, and says so", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId } = yield* finish(place, server);
        const failing = (why: RunnerError["why"]) =>
          Effect.fail(new RunnerError({ why, message: "Git stopped." }));
        answerWith(place, failing("failed"));
        expect((yield* server.toMerge({ runId })).notProved).toContain(unknown);
        // Nothing can be merged from a folder that is gone.
        answerWith(place, failing("folderMissing"));
        expect((yield* server.receipt({ runId })).notProved).not.toContain(unknown);
      }),
    );
  }).pipe(Effect.scoped),
);

const layerOutside = Layer.mergeAll(
  layerFakeRunFolders,
  Layer.succeed(Projects, {
    folderOf: () => Effect.succeed("/project"),
    placeOf: () => Effect.succeed({ name: "~/code/birds", kind: "own" }),
    topOf: (top) => Effect.succeed(top),
  }),
  layerStore.pipe(Layer.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
).pipe(Layer.provide(NodeServices.layer));

it.effect("waits five seconds for it, and no longer", () =>
  Effect.gen(function* () {
    Object.assign(yield* RunFolders, { mergeRisks: () => Effect.never });
    const found = yield* Effect.forkChild(mergeRisksOf(runRecord()));
    yield* TestClock.adjust("5 seconds");
    expect(yield* Fiber.join(found)).toEqual([unknown]);
  }).pipe(Effect.provide(layerOutside)),
);
